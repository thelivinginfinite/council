import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI, abs, max, min } = Math
const TAU = 2 * PI
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const mix = (a, b, amount) => a + (b - a) * amount
const smooth = THREE.MathUtils.smoothstep
const sides = [-1, 1]
const pigment = (hex, metal = 0, light = 0) => ({ color: new THREE.Color(hex), metal, light })

const steel = pigment(0x929eb3, .71)
const gunmetal = pigment(0x495671, .65)
const silver = pigment(0xe3f2ff, .78)
const black = pigment(0x131422, .2)
const gold = pigment(0xe4a34a, .76)
const brass = pigment(0x985d2f, .65)
const brightGold = pigment(0xffde83, .7, .13)
const leather = pigment(0x4a2827)
const ivory = pigment(0xf4ebd4)
const wine = pigment(0x710729)
const scarlet = pigment(0xb40c2c)
const ocean = pigment(0x134365)
const teal = pigment(0x158899)
const ice = pigment(0x5eeeff, .08, 2.4)
const ember = pigment(0xff9b28, .08, 2.8)
const sun = pigment(0xffeba9, .08, 2.5)

// Shared wear mask. Grain, pits and drag marks are stored separately so the
// same pattern can tint linen and break up polished specular highlights.
function patina() {
  const n = 256, pix = new Uint8Array(n*n*4)
  let seed = 7429361
  function random() {
    seed = Math.imul(seed,1664525)+1013904223 >>> 0
    return seed/4294967296
  }
  for (let i=0; i<pix.length; i+=4) {
    pix[i]=random()*255
    pix[i+1]=random()<.055 ? 170+85*random():0
    pix[i+3]=255
  }
  for (let j=0; j<400; ++j) {
    const x=random()*n, y=random()*n, a=random()*PI, length=random()**2*37+3
    for (let i=0; i<length; ++i) {
      const u=(x+i*cos(a))&255
      const v=(y+i*sin(a))&255
      pix[4*(u+n*v)+2]=255*sin(PI*i/length)*(.6+random()*.4)
    }
  }
  const map=new THREE.DataTexture(pix,n,n)
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  map.magFilter=THREE.LinearFilter
  map.minFilter=THREE.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}
const wearMap=patina()

// A shared surface per actor keeps the many small inlays in the same draw as
// their plate. The reflected light strip also reads in the inventory studio.
function finish() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .8, metalness: 1,
  })
  material.onBeforeCompile = shader => {
    shader.uniforms.wearMap={value:wearMap}
    shader.vertexShader = 'attribute vec2 finish; varying vec2 vFinish; varying vec2 vPlate;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vFinish = finish; vPlate = 1.97 * (position.xy + vec2(.81,-.52) * position.z);')
    shader.fragmentShader = 'varying vec2 vFinish; varying vec2 vPlate; uniform sampler2D wearMap;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 wear = texture2D(wearMap,vPlate).rgb;
        float tarnish = texture2D(wearMap,vPlate*.076).r;
        float grain = (wear.r-.5)*.6 + (tarnish-.5)*.42;
        diffuseColor.rgb *= 1. + grain * (.36 + vFinish.x) - .56 * wear.g * vFinish.x;
      `)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.x * 0.76;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness - vFinish.x * (0.62 - grain*.31);')
      .replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition);
        float rim = pow(clamp(1.0 - dot(normal, eye), 0.0, 1.0), 3.0);
        float horizon = dot(reflect(-eye, normal), vec3(-0.36, 0.89, 0.26));
        float gleam = 1.0 - smoothstep(.0, .21, abs(horizon - .47));
        vec3 bounce = vec3(.55, .78, 1.) * (.11 + .23 * horizon + .94 * gleam);
        outgoingLight += diffuseColor.rgb * (.11 + vFinish.y + bounce * vFinish.x)
                       + (wear.b * .39 * vFinish.x) * (vec3(.55) + diffuseColor.rgb)
                       + rim * vec3(.11, .14, .2) * (.55 + vFinish.x);
        #include <opaque_fragment>`)
  }
  return material
}

function bone(parent, x = 0, y = 0, z = 0) {
  const joint = new THREE.Bone()
  joint.position.set(x, y, z)
  parent.add(joint)
  return joint
}

// Bind the rigid pieces to one skeleton. The flowing mantle, colored hip
// panels and props retain separate geometry for their independent updates.
function bindPlate(root,material) {
  const joints=[], pieces=[], meshes=[]
  root.updateMatrixWorld()
  root.traverse(node=>{
    if (node.isBone) joints.push(node)
    if (node.isMesh && node.material===material) meshes.push(node)
  })
  for (const mesh of meshes) {
    const g=mesh.geometry.applyMatrix4(mesh.matrixWorld)
    const n=g.attributes.position.count
    const ids=new Uint16Array(n*4)
    const weights=new Float32Array(n*4)
    const id=joints.indexOf(mesh.parent)
    for (let i=0; i<n; ++i) {
      ids[4*i]=id
      weights[4*i]=1
    }
    g.setAttribute('skinIndex',new THREE.BufferAttribute(ids,4))
    g.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4))
    pieces.push(g)
    mesh.removeFromParent()
  }
  const actor=new THREE.SkinnedMesh(mergeGeometries(pieces),material)
  actor.bind(new THREE.Skeleton(joints))
  actor.boundingSphere=new THREE.Sphere(V(0,1.1,0),2.5)
  actor.castShadow=true
  root.add(actor)
  return actor
}

// Build indexed surfaces in joint space. Widths in the ring profiles are radii.
class Sculpt {
  xyz = []
  rgb = []
  finish = []
  index = []

  point([x, y, z], ink, shade = 1) {
    this.xyz.push(x, y, z)
    const { color, metal, light } = ink
    this.rgb.push(color.r * shade, color.g * shade, color.b * shade)
    this.finish.push(metal, light)
  }

  grid(width, height, put, loop = false) {
    const first = this.xyz.length / 3
    const cols = loop ? width : width + 1
    for (let j = 0; j <= height; ++j) {
      for (let i = 0; i < cols; ++i) {
        put(i / width, j / height, i, j)
        if (j < height && i < width) {
          const a = first + j * cols + i
          const b = first + j * cols + (i + 1) % cols
          this.index.push(a, b, a + cols, b, b + cols, a + cols)
        }
      }
    }
  }

  rings(ink, rows, count = 14, shape = null) {
    this.grid(count, rows.length - 1, (u, v, i, j) => {
      const [y, rx, rz, cx = 0, cz = 0, shade = 1] = rows[j]
      const angle = TAU * u
      const p = [cx + rx * sin(angle), y, cz + rz * cos(angle)]
      this.point(shape ? shape(p, angle, j) : p, ink, shade)
    }, true)
  }

  oval(ink, x, y, z, rx, ry = rx, rz = rx, count = 10) {
    const steps = Math.ceil(count / 2)
    this.grid(count, steps, (u, v) => {
      const r = sin(v * PI)
      this.point([x + rx * r * sin(u * TAU), y - ry * cos(v * PI), z + rz * r * cos(u * TAU)], ink)
    }, true)
  }

  // Curves are [x, y, z, radius] knots. The optional squash makes flat locks of hair.
  thread(ink, points, radius = .008, n = 6, squash = 1, steps = 0) {
    let path = points.map(p => V(...p))
    if (steps) path = new THREE.CatmullRomCurve3(path, false, 'catmullrom').getPoints(steps)
    let normal = V(0, 0, 1)
    let lateral
    this.grid(n, path.length - 1, (u, v, i, j) => {
      if (!i) {
        const dir = path[min(j + 1, path.length - 1)].clone().sub(path[max(0, j - 1)]).normalize()
        if (abs(normal.dot(dir)) > .99) normal = V(1, 0, 0)
        lateral = V().crossVectors(normal, dir).normalize()
        normal = V().crossVectors(dir, lateral).normalize()
      }
      const t = v * (points.length - 1)
      const k = min(points.length - 2, Math.floor(t))
      const r = mix(points[k][3] ?? radius, points[k + 1][3] ?? radius, t - k)
      const p = path[j].clone()
        .addScaledVector(lateral, r * cos(TAU * u))
        .addScaledVector(normal, r * sin(TAU * u) * squash)
      this.point(p.toArray(), ink, .83 + .17 * sin(TAU * u))
    }, true)
  }

  // Vertical polygon, with a raised ridge down the center.
  facet(ink, outline, x, y, z, depth) {
    const first = this.xyz.length / 3
    this.point([x, y, z + depth], ink)
    for (let i = 0; i < outline.length; ++i) {
      const [dx, dy] = outline[i]
      this.point([x + dx, y + dy, z], ink, dx > 0 ? .67 : 1)
      this.index.push(first, first + i + 1, first + (i + 1) % outline.length + 1)
    }
  }

  jewel(ink, x, y, z, w, h, d) {
    this.facet(ink, [[0, -h], [w, 0], [0, h], [-w, 0]], x, y, z, d)
  }

  band(ink, y, xRadius, zRadius, h = .024, x = 0, z = 0, count = 14) {
    this.rings(ink, [
      [y - h/2, xRadius * .88, zRadius * .88, x, z, .6],
      [y - h/3, xRadius, zRadius, x, z, .88],
      [y + h/3, xRadius, zRadius, x, z],
      [y + h/2, xRadius * .89, zRadius * .89, x, z],
    ], count)
  }

  mount(parent, material) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3))
    geo.setAttribute('finish', new THREE.Float32BufferAttribute(this.finish, 2))
    geo.setIndex(this.index)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, material)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }
}

// Heraldry follows the curvature of its backing panel.
function cross(part, ink, map, x, y, width, height) {
  for (const vertical of [true, false]) {
    part.grid(4, 14, (u, v) => {
      const long = v * 2 - 1
      const short = (u * 2 - 1) * (.2 + .23 * long ** 4)
      part.point(map(x + width * (vertical ? short : long),
        y + (vertical ? height * long : width * short + height * .17), vertical ? .006 : .007), ink)
    })
  }
}

function cuirass(spine, material, squire) {
  const p = new Sculpt()
  p.rings(black, [[-.05,.22,.14],[.25,.231,.154],[.5,.345,.174],[.67,.29,.135],[.75,.117,.1]])
  p.rings(steel, [
    [.026,.22,.145], [.1,.235,.152], [.195,.243,.156], [.28,.295,.18,0,.01],
    [.405,.327,.212,0,.03], [.515,.344,.22,0,.024], [.63,.355,.17], [.718,.211,.123], [.749,.114,.096],
  ], 22)
  for (let i = 0; i < 3; ++i) {
    const y = .09 + .074 * i
    const rx = .249 + .014 * i
    const rz = .164 + .013 * i
    p.rings(i === 2 ? steel : gunmetal, [[y,rx,rz],[y+.04,rx-.005,rz],[y+.086,rx-.01,rz-.01]])
    p.band(i === 2 ? gold : brass, y, rx+.003, rz+.003, .018)
  }
  p.band(gunmetal, .696, .212, .15, .065)
  p.band(gold, .717, .219, .153)
  p.band(squire ? teal : scarlet, .747, .159, .126, .048)
  p.band(squire ? ocean : wine, .767, .161, .127, .018)

  // The surcoat curves forward over the ridged breastplate.
  function tabard(x, y, d = 0) {
    const z = .196 + .075 * Math.exp(-(((y - .463) / .176) ** 2)) - .057 * smooth(y, .54, .7)
    return [x, y, z + d - 1.08 * x*x + .005 * cos(x * 57)]
  }
  p.grid(20, 20, (u, v) => {
    const x = (u * 2 - 1) * (.145 + v * .056)
    p.point(tabard(x, .041 + v * .626), squire ? ocean : ivory, .93 + .07 * cos(x * 57))
  })
  for (const s of sides) {
    p.grid(2, 16, (u, v) => p.point(tabard(s * (.134 + v * .056 + u*.014), .041 + v * .626, .004), gold))
    for (let i=0; i<4; ++i) {
      p.thread(i % 2 ? brass : gold, [
        [s*.178,.308+i*.037,.191], [s*.252,.38+i*.033,.187], [s*.302,.468+i*.025,.153],
      ], .009)
    }
    p.oval(brass, s*.221,.625,.173,.073,.077,.034)
    p.jewel(gold, s*.221,.625,.207,.065,.082,.016)
    p.jewel(squire ? ice : ember,s*.221,.625,.223,.021,.034,.013)
  }
  cross(p,squire ? ivory : black,tabard,0,.4,.14,.208)
  p.mount(spine,material)
}

function portrait(head, material, squire) {
  const p = new Sculpt()
  const eyes = new Sculpt()
  const brows = new Sculpt()
  const skin = pigment(squire ? 0xb87856 : 0xe4a282)
  const shade = pigment(squire ? 0x774535 : 0xa16651)
  const scar = pigment(0x91322f)
  const brow = pigment(0x482524)
  const lips = pigment(squire ? 0x934335 : 0xb94d50)
  const hair = squire ? [pigment(0x18111d),pigment(0x392e36),pigment(0x272335)] :
    [pigment(0xa2a5b8,.14),pigment(0xcbd0de,.18),pigment(0xe8e6ea,.11)]
  const jaw = squire ? 1.19 : 1
  const skull = [
    [.028,.037,.043,0,.056,.54], [.044,.054*jaw,.069,0,.056,.78],
    [.068,.076*jaw,.097,0,.031], [.096,.091*jaw,.115,0,.018],
    [.122,.107*jaw,.129,0,.004], [.15,.125,.145,0,-.008], [.174,.136,.151,0,-.014],
    [.197,.134,.145,0,-.018,.81], [.214,.135,.149,0,-.018,.78],
    [.228,.133,.158,0,-.019], [.244,.132,.159,0,-.02],
    [.268,.133,.155,0,-.021], [.302,.13,.142,0,-.019],
    [.347,.098,.113,0,-.025], [.381,.037,.064,0,-.016],
  ]
  p.rings(skin, skull, 32, ([x,y,z],a,j) => {
    if (cos(a)>0) z = skull[j][4] + skull[j][2] * cos(a) ** .65
    return [x,y,z]
  })
  p.rings(skin, [[-.054,.087,.075,0,0,.68],[.004,.076,.07,0,0,.54],[.124,.087,.103,0,-.011,.68]])
  p.rings(skin, [[.133,.009,.01,0,.138,.52],[.141,.027,.021,0,.148,.68],
    [.151,.021,.03,0,.147],[.18,.016,.025,0,.134],[.228,.014,.015,0,.126]], 12)
  for (const s of sides) {
    const x = s * .058
    p.oval(skin,s*.134,.166,-.014,.022,.047,.023)
    p.oval(shade,s*.023,.145,.147,.012,.009,.012)
    p.oval(brow,s*.017,.14,.159,.006,.003,.003)
    p.thread(lips,[[0,.106,.135,.006],[s*.012,.108,.135,.007],[s*.036,.099,.127,.001]],.006,6,.91,5)
    p.thread(brow,[[0,.101,.14],[s*.036,.098,.127,.001]],.002)
    brows.thread(squire ? black : brow,[
      [s*.019,.221,.139,.006],[s*.04,.223,.139,.01],[s*.076,.231,.127,.008],[s*.108,.222,.099,.001],
    ],.009,6,.65,8)
    // Narrowed eyes, lash, reflected thread of light
    const eye = (u,v) => {
      const d = u * 2 - 1
      return [x+s*.036*d,.199+.004*d+(v-.46)*.018*(1-d*d),.126-.014*d-.005*d*d]
    }
    eyes.grid(12,2,(u,v) => eyes.point(eye(u,v),ivory))
    eyes.oval(black,x,.2,.127,.013,.012,.004)
    eyes.oval(squire ? brass : teal,x,.199,.131,.009,.008,.003)
    eyes.oval(black,x,.201,.134,.005,.006,.002)
    eyes.oval(ivory,x-.004,.203,.136,.0025)
    eyes.thread(black,[eye(0,1),eye(.52,1),eye(.91,1),[s*.103,.208,.101,.001]],squire?.003:.004,5,1,7)
    if (squire) {
      p.thread(hair[0],[[0,.119,.136,.003],[s*.027,.116,.133,.008],[s*.044,.091,.119,.005]],.007,6,1,6)
      p.thread(hair[2],[[s*.122,.177,.046,.008],[s*.11,.115,.06,.019],
        [s*.082,.07,.093,.021],[s*.048,.053,.114,.028],[0,.048,.122,.023]],.02,9,.67,12)
    }
  }
  p.oval(lips,0,.094,.131,.027,.007,.007)
  p.thread(scar,[[-.069,.199,.123,.005],[-.08,.175,.122,.004],
    [-.085,.15,.115,.004],[-.08,.11,.108,.0001]],.003,6,.65,9)
  if (!squire) p.thread(scar,[[-.039,.28,.137,.003],[-.06,.23,.13,.005],[-.069,.2,.122,.002]],.004)

  // A swept crown and individual tapered locks, shaped in the same space as the face.
  p.rings(hair[0],[[.036,.081,.047,0,-.093],[.174,.147,.106,0,-.093],[.277,.15,.153,0,-.05],
    [.322,.15,.176,0,-.032],[.387,.117,.139,0,-.022],[.418,.005,.007,0,-.02]],20)
  for (const s of sides) {
    for (let i=0; i<9; ++i) {
      const t = i/8
      const path = [
        [-s*.014,.347+.046*sin(t*PI),.117-.286*t,.034],
        [s*(.069+.013*sin(i*17)),.393-.043*t,.102-.273*t,.048],
        [s*(.142+.013*sin(8*i)),.314-.061*t,.075-.23*t,.044],
        [s*(.164+.023*cos(12*i)),.247-.129*t,.035-.209*t,.028],
        [s*(.174+.034*sin(7*i)),.23-.17*t,-.016-.205*t,.002],
      ]
      p.thread(hair[(1+i)%3],path,.04,7,.79,12)
      if (i%2===0) p.thread(hair[2],path.map(([x,y,z],j)=>[x+s*.011,y+.027,z+.007*j,j===4?.001:.004]),.005,5,1,12)
    }
    if (squire) {
      p.thread(hair[0],[[s*.054,.37,.117,.021],[s*.12,.307,.11,.022],[s*.1,.209,.124,.003]],.016,6,.5,10)
      p.thread(hair[1],[[s*.008,.382,.116,.034],[s*.047,.341,.142,.02],[s*.039,.257,.152,.002]],.019,6,.53,12)
      continue
    }
    for (let i=0; i<3; ++i) {
      const t=i/2
      p.thread(hair[i],[
        [s*.045,.37,.123,.017],[s*.111,.308,.104,.023],[s*(.132+.014*t),.221,.069,.021],
        [s*.156,.154,.044+.016*t,.019],[s*(.127+.048*t),.046,.084+.031*t,.016],
        [s*(.144+.018*t),-.052,.157+.011*t,.012],[s*(.077+.086*t),-.152-.092*t,.246,.001],
      ],.018,7,.66,24)
    }
    const arc = [[0,.276,.146],[s*.05,.274,.139],[s*.114,.264,.102],[s*.165,.24,.031],[s*.171,.223,-.067]]
    p.thread(brass,arc,.016,7,.56,12)
    for (const j of sides) p.thread(brightGold,arc.map(([x,y,z])=>[x,y+j*.01,z+.006]),.004,5,1,11)
  }
  if (!squire) {
    p.jewel(gold,0,.275,.148,.052,.045,.013)
    cross(p,black,(x,y,d)=>[x,y,.158+d],0,.275,.024,.032)
  }
  p.mount(head,material)
  const eyelids = bone(head,0,.198)
  eyes.mount(eyelids,material).position.y=-.198
  const expression = bone(head)
  brows.mount(expression,material)

  const locks = bone(head,0,.25,-.112)
  if (!squire) {
    const braid = new Sculpt()
    for (let i=-7; i<=7; ++i) {
      const t = i/7
      const l = .965 - .423 * t*t + .104*cos(17*i)
      braid.thread(hair[(i+9)%3],[
        [t*.106,.098,-.045,.034],[t*.175,-.008,-.115+.041*t*t,.05],[t*.149,-.216,-.134,.047],
        [t*.196,-l*.57,-.165+.031*sin(i),.047], [t*.177+.062,-l*.79,-.233+.019*sin(i),.036],
        [t*.19+.024,-l*.898,-.214,.024],[t*.207+.094,-l,-.27,.001],
      ],.036,7,.75,20)
    }
    braid.mount(locks,material)
  }
  return {locks,eyelids,expression}
}

function leg(pelvis, material, side, squire) {
  const thigh = bone(pelvis,side*.151)
  const shin = bone(thigh,0,-.523)
  const foot = bone(shin,0,-.526)
  const p = new Sculpt()
  p.rings(black,[[-.53,.099,.102],[-.366,.121,.132],[-.2,.149,.149],[.04,.142,.147]])
  p.rings(gunmetal,[[-.494,.104,.121],[-.39,.122,.136],[-.19,.152,.161],[-.111,.146,.16]])
  p.band(brass,-.352,.139,.153)
  p.band(gold,-.437,.121,.145)
  for (let i=0; i<3; ++i) {
    const y=-.29+i*.071
    const x=side*(.051-.013*i)
    p.rings(i === 1 ? gunmetal : steel,[
      [y,.136,.162,x,0,.82],[y+.059,.129,.157,x],[y+.083,.113,.12,x],
    ])
    p.band(i===0 ? gold : brass,y,.136,.164,.017,x)
  }
  p.oval(black,0,-.521,0,.119,.125,.123)
  p.mount(thigh,material)

  const q = new Sculpt()
  q.rings(steel,[[-.538,.089,.106],[-.478,.082,.094],[-.383,.093,.121,0,-.006],
    [-.237,.11,.139,0,-.02],[-.14,.107,.126],[-.043,.1,.112]])
  q.band(gunmetal,-.462,.099,.105,.054)
  q.band(gold,-.45,.1,.109,.018)
  q.thread(gold,[[0,-.48,.103,.003],[0,-.214,.123,.015],[0,-.048,.117,.008]])
  q.band(gunmetal,-.136,.12,.134,.06)
  q.band(brass,-.148,.119,.139,.025)
  q.oval(gunmetal,0,0,.072,.144,.129,.115)
  q.jewel(gold,0,0,.168,.13,.151,.038)
  q.jewel(squire ? ocean : steel,0,0,.182,.112,.128,.035)
  q.jewel(brightGold,0,.016,.216,.026,.057,.014)
  q.oval(gold,side*.136,.017,.072,.024,.026,.028,8)
  q.mount(shin,material)

  const r = new Sculpt()
  r.rings(black,[[-.14,.004,.006,0,.07],[-.138,.11,.206,0,.075],[-.09,.117,.21,0,.075],[.04,.08,.083]])
  r.rings(gunmetal,[[-.092,.119,.222,0,.075],[-.038,.118,.215,0,.074],[.023,.102,.148,0,.041],[.051,.085,.101]])
  r.band(brass,-.074,.12,.229,.019,0,.078)
  for (let i=0; i<3; ++i) {
    const z=.115+i*.057
    const y=.031-i*.025
    r.thread(i===2?gold:steel,[[-.113,-.058,z],[-.084,y-.017,z+.011],[0,y,z+.027],[.084,y-.017,z+.011],[.113,-.058,z]],.012)
  }
  r.mount(foot,material)
  return {thigh,shin,foot,side}
}

function regalia(pelvis, material, squire) {
  const p = new Sculpt()
  p.rings(black,[[-.137,.12,.106],[-.067,.277,.19],[.034,.285,.18],[.16,.233,.162]])
  p.band(leather,.131,.289,.219,.115)
  p.jewel(gold,0,.131,.222,.106,.073,.017)
  p.jewel(black,0,.131,.237,.076,.05,.009)
  p.jewel(squire?teal:scarlet,0,.131,.247,.044,.03,.017)
  for (const s of sides) {
    p.band(gold,.131+s*.043,.29,.221,.016)
    p.oval(brass,.237*s,.131,.119,.041,.042,.022)
    p.jewel(gold,.173*s,.132,.193,.068,.073,.021)
    p.jewel(black,.173*s,.132,.204,.055,.056,.024)
  }
  p.mount(pelvis,material)

  // The colored padded hip panels sit between the belt and the articulated
  // tassets. The surcoat remains in place throughout station interactions.
  const panels = new Sculpt()
  panels.rings(ivory,[
      [-.182,.281,.21,0,0,.56],[-.115,.32,.265,0,0,.74],
      [-.03,.327,.26],[.041,.305,.236],[.074,.282,.20],
  ],48,([x,y,z],a) => {
    const seam = .985 + .02 * cos(16*a)
    return [x*seam,y-.037*abs(cos(a)),z*seam]
  })
  panels.band(ivory,.056,.298,.215,.039)
    panels.band(ivory,-.142,.311,.247,.022)
  const cloth = panels.mount(pelvis,finish())
  // Keep both marks in garment space so they follow the cloth through every pose.
  const stains = new THREE.Vector2()
  if (!squire) {
    const finishCloth = cloth.material.onBeforeCompile
    cloth.material.onBeforeCompile = shader => {
      finishCloth(shader)
      shader.uniforms.stains = {value:stains}
      shader.vertexShader = 'varying vec3 fabric;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n fabric = position;')
      shader.fragmentShader = 'varying vec3 fabric; uniform vec2 stains;\n' + shader.fragmentShader.replace(
        '#include <alphatest_fragment>', `
          #include <alphatest_fragment>
          float edge = .009*sin(fabric.x*85. + fabric.z*46.) + .036*grain;
          float height = fabric.y + edge;
          float wet = stains.x * (1.-smoothstep(.006,.05,height+.22*abs(fabric.x+.07)-.12*fabric.z));
          float soil = stains.y * (1.-smoothstep(-.028,.01,height+.29*abs(fabric.x-.105)+.07*fabric.z));
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.7,.32,.004)*(1.+grain),wet);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.104,.021,.003)*(1.+grain),soil);
        `)
    }
  }
  const dyes = [0xfff9ec,0x429dff,0xb980ff]
  let previous = -1
  if (squire) cloth.material.color.setHex(0x265677)

  const hem = new Sculpt()
  function map(x,y,d=0) {
      // Hang the lower tabard below the padded waistband.
      if (!squire) y=.65*y-.224
    return [x,y,d+.036+ .043 * -y + .014 * cos(x*53)]
  }
  hem.grid(16,10,(u,v) => {
    const x=(2*u-1)*(.148-.021*v)
    const y=(v-1)*(.622-.074*abs(2*u-1))
    hem.point(map(x,y), (u<.08 || u>.92 || !v) ? brass : squire ? ocean : ivory, .67+v*.29+.09*cos(x*53))
  })
  cross(hem,squire?ivory:black,map,0,-.328,.092,.154)
  const tail=bone(pelvis,0,.08,.213)
  hem.mount(tail,material)
  return {
    tail,
    equip(type,wet,soiled) {
      stains.set(wet?1:0,soiled?1:0)
      if (!squire && previous !== type) {
        cloth.material.color.setHex(dyes[type] ?? dyes[0])
        previous = type
      }
    },
  }
}

// Two independent warning lamps are set into the belt, with matching
// repeaters on the mantle so they remain legible while running north.
const auraPixels=new Uint8Array(32*32*4).fill(255)
for (let i=0; i<32*32; ++i) {
  const radius=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5)/16
  auraPixels[i*4+3]=255*max(0,1-radius)**2
}
const lampGlow=new THREE.DataTexture(auraPixels,32,32)
lampGlow.magFilter=THREE.LinearFilter
lampGlow.needsUpdate=true

function lamp(parent, side, rear=false) {
  const p = new Sculpt()
  const ink = side < 0 ? ice : ember
  p.jewel(ink,0,0,0,.051,.065,.025)
  p.jewel(ink,0,0,0,.051,.065,-.021)
  const mesh=p.mount(parent,finish())
  if (!rear) mesh.position.set(side*.173,.132,.225)
  mesh.castShadow=false
  const halo=new THREE.Sprite(new THREE.SpriteMaterial({
    color:side<0?0x00caff:0xff781d, map:lampGlow, depthWrite:false, blending:THREE.AdditiveBlending,
  }))
  halo.scale.setScalar(rear?.58:.23)
  halo.position.z=rear?-.073:.092
  mesh.add(halo)
  return mesh
}

function mantle(spine, material, squire) {
  const p = new Sculpt()
  const cape = bone(spine,0,.673,-.104)
  const size = squire ? 1.41 : 1.68
  const dye = squire ? teal : scarlet
  const trim = squire ? silver : gold
  const cloth = (u,v) => {
    const a = 2*u-1
    const ripple = sin(a*16+v*2.2) + .32*sin(a*33+v*1.4)
    const h = size - .146 * abs(a) + .031*sin(14*a)
    return [a * (.34+.308*v), -v*h, -.096 - .564*v**.72 + a*a*.116 + ripple*(.033+v*.048)]
  }
  // Multiple narrow braid rows around the hem, wider folds in the center.
  const xs = [0,.012,.023,.03,...Array.from({length:41},(_,i)=>.045+i*.91/40),.97,.977,.988,1]
  const ys = [...Array.from({length:20},(_,i)=>i*.05),.97,.978,.992,1]
  p.grid(xs.length-1,ys.length-1,(u,v,i,j) => {
    const edge = min(i,xs.length-1-i,ys.length-1-j)
    const color = edge === 1 || edge === 3 ? trim : edge === 2 ? (squire ? ocean : wine) : dye
    p.point(cloth(xs[i],ys[j]),color,.63+.22*sin((2*xs[i]-1)*16+ys[j]*2.2)-.13*v)
  })
  const sigil=(x,y,d)=>{
    const [a,b,c]=cloth(.5+x,.625-y)
    return [a,b,c-.017-d]
  }
  cross(p,trim,sigil,0,0,.18,.183)
  cross(p,black,(x,y,d)=>sigil(x,y,d+.012),0,0,.157,.16)
  const lamps=squire?[]:sides.map(side=>lamp(cape,side,true))
  const mesh = p.mount(cape,material)
  const pos = mesh.geometry.attributes.position
  const rest = pos.array.slice()
  const pins=sides.map(side=>ys.indexOf(.5)*xs.length+xs.findIndex(x=>x>=.5+side*.31))
  return (time,run,turn,lean,wet,soiled,paperDoll) => {
    const gust=paperDoll ? 0 : (.75+.13*sin(time*1.5))*(1-.42*run)
    cape.rotation.x=.094 + run*.64 - lean*.7
    cape.rotation.z=turn*.115-.14*gust
    const sweep=time*(2+5*run)
    const drift=time*2
    for (let i=0; i<pos.count; ++i) {
      const x=rest[i*3], y=rest[i*3+1], z=rest[i*3+2]
      const f=-y/size
      const displacement = sin(5*y+6*x+sweep) * f
      pos.setXYZ(i,x+f*f*(.12*sin(drift+3*y)+.16*turn-.61*gust), y+.024*displacement,
        z + displacement*(.06 + .1*run))
    }
    pos.needsUpdate = true
    lamps.forEach((lamp,i)=>{
      lamp.visible=i?!!soiled:!!wet
      if (!lamp.visible) return
      lamp.position.fromBufferAttribute(pos,pins[i])
      lamp.position.z-=.032
      lamp.scale.setScalar(1+.096*sin(time*8.1))
    })
  }
}

function arm(spine,material,side,squire) {
  const shoulder = bone(spine,side*.376,.602)
  const elbow = bone(shoulder,0,-.365)
  const hand = bone(elbow,0,-.362)
  const p = new Sculpt()
  p.rings(black,[[-.413,.064,.086],[-.336,.11,.118],[-.168,.138,.14],[.051,.127,.141]])
  p.band(brass,-.306,.125,.132)
  p.oval(gunmetal,0,-.358,-.027,.123,.104,.119)
  for (let i=0; i<2; ++i) {
    const x=side*(.021+.016*i), y=-.251+i*.098, rx=.153+i*.026, rz=.166+i*.024
    p.rings(steel,[[y,rx,rz,x,0,.8],[y+.092,rx-.017,rz-.01,x],[y+.128,rx-.046,rz-.044,x]])
    p.band(i?gold:brass,y,rx+.004,rz+.004,.022,x)
  }
  const x = side*.041
  p.rings(squire ? gunmetal : steel, [
    [-.061,.204,.222,x],[-.022,.204,.219,x],[.076,.187,.207,x],
    [.158,.146,.171,x],[.195,.08,.126,x],[.211,.001,.002,x],
  ],18)
  p.band(gold,-.049,.216,.231,.04,x,0,18)
  p.band(brass,-.009,.21,.225,.013,x,0,18)
  for (let i=0; i<12; ++i) {
    const a = i*TAU/12
    p.oval(brightGold,x+.203*sin(a),.022,.218*cos(a),.011,.011,.011,6)
  }
  p.jewel(gold,x,.067,.22,.079,.113,.028)
  p.jewel(black,x,.067,.238,.056,.085,.024)
  cross(p,brightGold,(dx,dy)=>[dx,dy,.264],x,.066,.043,.069)
  for (const k of sides) {
    p.thread(gold,[[x,.198,0],[x+side*.025,.187,.113*k],
      [x+side*.073,.13,.159*k],[x+side*.14,.014,.17*k]],.013,6,1,8)
    p.thread(brass,[[x+side*.058,.105,k*.178],[x+side*.128,.173,k*.104],
      [x+side*.176,.194,k*.079,.002]],.014)
  }
  p.mount(shoulder,material)

  const q=new Sculpt()
  q.rings(steel,[[-.338,.072,.079],[-.246,.085,.093],[-.123,.114,.119],[-.044,.116,.118],[.024,.096,.098]])
  q.band(gunmetal,-.072,.128,.134,.092)
  q.band(gold,-.036,.129,.136,.026)
  q.band(brass,-.111,.123,.126,.018)
  q.jewel(squire?teal:gold,0,-.142,.12,.044,.092,.013)
  q.band(gold,-.267,.094,.102)
  q.oval(leather,0,-.368,0,.087,.094,.097)
  for (let i=0; i<4; ++i) {
    const z=-.063+i*.041
    q.thread(steel,[[.044*side,-.299,z],[.091*side,-.339,z],[.088*side,-.388,z],[.041*side,-.423,z]],.021)
  }
  q.oval(gunmetal,-side*.059,-.348,.048,.042,.052,.053)
  q.mount(elbow,material)
  return {shoulder,elbow,hand,side}
}

function shield(hand, material) {
  const p = new Sculpt()
  const shield = bone(hand)
  const face = (x,y,d=0) => [x,y,.23 + d - .95 * x*x - .17*y*y]
  const contour = (u,v,d) => {
    const a = 2*u-1
    const r = 1 - v
    const x = a*.288*(1-.211*r*r-.786*r**4)
    return face(x, .47 - r*1.04 - .099*abs(a)*v**5,d)
  }
  p.grid(22,28,(u,v,i,j)=>{
    const edge=min(i,22-i,j,28-j)
    const ink=edge===0 ? brass : edge===1 ? brightGold : edge===2 ? black : ivory
    p.point(contour(u,v,0),ink)
  })
  for (const u of [0,1]) {
    p.thread(brass, Array.from({length:12},(_,i)=>contour(u,i/11,.002)),.019)
    for (let i=2; i<=10; ++i) p.oval(gold,...contour(.047+u*.906,i/11,.004),.013,.013,.014,6)
  }
  p.thread(gold,Array.from({length:9},(_,i)=>contour(i/8,1,.004)),.018)
  cross(p,gold,face,0,-.03,.221,.356)
  cross(p,black,(x,y,d)=>face(x,y,d+.006),0,-.03,.2,.322)
  p.jewel(gold,0,.03,.245,.072,.105,.021)
  p.jewel(wine,0,.03,.266,.045,.071,.024)
  p.jewel(ember,0,.03,.292,.018,.037,.008)
  p.thread(leather,[[0,-.159,.22],[0,-.092,0],[0,.093,0],[0,.163,.22]],.029,8)
  p.mount(shield,material)
  return shield
}

function sword(hand, material) {
  const p = new Sculpt()
  p.rings(leather,[[-.265,.034,.034],[.216,.034,.034]],10)
  for (let i=0; i<9; ++i) p.band(i%4?brass:gold,-.227+i*.051,.039,.038,.016)
  p.oval(gold,0,-.272,0,.061,.074,.056)
  p.jewel(ember,0,-.273,.054,.033,.048,.013)
  for (const s of sides) {
    p.thread(gold,[[0,.199,0,.073],[s*.103,.21,0,.03],[s*.204,.245,0,.052],[s*.255,.306,0,.002]],.036,9,.65,10)
    p.thread(brightGold,[[s*.042,.201,.017,.021],[s*.163,.202,.012,.022],[s*.218,.16,0,.001]],.016,6,.74,7)
  }
  const edge = [[0,-.577],[.077,-.483],[.064,.385],[0,.585],[-.064,.385],[-.077,-.483]]
  for (const s of sides) {
    p.facet(silver,edge,0,.874,0,s*.032)
    p.thread(sun,[[s*.074,.306,0,.012],[s*.066,1.26,0,.014],[0,1.463,0,.002]])
    p.thread(ember,[[0,.28,s*.01,.027],[0,.66,s*.028,.016],[0,.94,s*.032,.013],[0,1.42,s*.003,.001]])
    p.jewel(gold,0,.276,s*.024,.113,.201,s*.036)
    p.jewel(black,0,.264,s*.057,.064,.132,s*.029)
    p.jewel(sun,0,.263,s*.084,.034,.072,s*.019)
  }
  p.mount(hand,material)
}

function hammer(hand, material) {
  const p = new Sculpt()
  p.rings(gunmetal,[[-.555,.044,.044],[.938,.044,.044]],10)
  for (const y of [-.52,-.39,-.22,.155,.211,.47,.725,.768]) p.band(gold,y,.056,.056,.026)
  p.oval(brass,0,-.562,0,.07,.118,.07)
  p.thread(ice,[[0,.212,.045],[0,.762,.045]],.008)
  const top = new Sculpt()
  for (const s of sides) {
    top.rings(gunmetal,[[0,.166,.166],[s*.224,.19,.19],[s*.301,.237,.228],[s*.393,.23,.23],[s*.43,.179,.18],[s*.437,.001,.001]],8)
    top.band(gold,s*.16,.202,.21,.048,0,0,8)
    top.band(ice,s*.24,.215,.213,.029,0,0,8)
    top.band(steel,s*.321,.246,.238,.084,0,0,8)
    top.band(ice,s*.39,.239,.235,.052,0,0,8)
    p.jewel(gold,0,.997,.187*s,.173,.266,.061*s)
    p.jewel(black,0,.997,.229*s,.124,.215,.059*s)
    p.jewel(ice,0,.997,.27*s,.093,.168,.057*s)
    p.jewel(ice,0,1.17,0,.098,.253,.08*s)
  }
  top.mount(bone(hand,0,.997),material).rotation.z = PI/2
  p.mount(hand,material)
}

// Soft additive light around the weapon. The two perpendicular ribbons
// preserve its glow when the blade turns edge-on in a swing.
function aura(hand, squire) {
  const p = new Sculpt()
  for (let i=0;i<2;++i) {
    p.grid(12,12,(u,v) => {
      const w = (u-.5)*(squire ? .86 : .476)
      const y = squire ? .3+1.447*v : .069+1.511*v
      const x = squire ? y-.996 : w
      const h = squire ? .997+w : y
      const falloff = (1-abs(u*2-1))**4 * sin(v*PI)**1.3
      p.point([i && !squire ? 0:x, i && squire ? .997:h, i?w:0], squire?ice:ember,falloff)
    })
  }
  const mat = new THREE.MeshBasicMaterial({
    vertexColors:true,blending:THREE.AdditiveBlending,transparent:true,
    depthWrite:false,side:THREE.DoubleSide,opacity:.41,
  })
  mat.forceSinglePass=true
  const mesh=p.mount(hand,mat)
  mesh.castShadow=false
  return mat
}

export function makeKnight(isSquire = false) {
  const root = new THREE.Group()
  root.name = isSquire ? 'Squire' : 'Xenaria III'
  const rig = bone(root)
  if (isSquire) rig.scale.set(.9,.835,.88)
  const material = finish()
  const pelvis = bone(rig,0,1.16)
  const spine = bone(pelvis,0,.081)
  const head = bone(spine,0,.742,.022)
  const {locks,eyelids,expression} = portrait(head,material,isSquire)
  const legs = sides.map(side => leg(pelvis,material,side,isSquire))
  const arms = sides.map(side => arm(spine,material,side,isSquire))
  const [right,left] = arms
  const belt = regalia(pelvis,material,isSquire)
  const lamps = isSquire ? [] : sides.map(side => lamp(pelvis,side))
  const cape = mantle(spine,finish(),isSquire)
  cuirass(spine,material,isSquire)
  const props=finish()
  const guard = isSquire ? null : shield(left.hand,props)
  const weapon = bone(right.hand)
  if (isSquire) hammer(weapon,props)
  else sword(weapon,props)
  const glow = aura(weapon,isSquire)
  const actor=bindPlate(root,material)

  let clock = 0, stride = 0, run = 0, kneel = 0, fallen = 0
  const relative = new THREE.Quaternion()
  const grip = new THREE.Euler(0,0,0,'YXZ')

  // Pose a prop relative to the actor while preserving the hand's animated pivot.
  function orient(prop, pitch, yaw, roll) {
    relative.identity()
    for (let joint=prop.parent; joint!==rig; joint=joint.parent) {
      relative.premultiply(joint.quaternion)
    }
    prop.quaternion.setFromEuler(grip.set(pitch,yaw,prop===weapon?0:roll)).premultiply(relative.invert())
    if (prop===weapon) prop.rotateY(roll)
  }

  function update(dt=0, state={}) {
    const {
      moving=false,attack=0,dead=false,changing=false,hit=0,dodge=0,wet=false,soiled=false,
      brief=0,paperDoll=false,
    }=state
    clock=state.time ?? clock+dt
    const t=clock+(isSquire ? 1.77 : 0)
    run=THREE.MathUtils.damp(run, moving && !dead ? 1:0,14,dt)
    kneel=THREE.MathUtils.damp(kneel,changing?1:0,11,dt)
    fallen=THREE.MathUtils.damp(fallen,dead?1:0,7,dt)
    stride+=dt*(isSquire ? 12.8:11.75)*(.65+run*.35)
    const step=cos(stride)*run
    const fear=isSquire ? 0 : state.fear ?? 0
    const shake=smooth(fear,.46,.97)*(1-kneel)
    const tremor=shake*(sin(42*t)+.63*sin(27*t))
    const breath=sin(t*(2.65+2.8*fear))
    const dodgePose=sin(PI*dodge)
    const stroke=sin(PI*attack)
    const swing=smooth(attack,.23,.71)
    const twist=stroke*(2*swing-1)
    const lean=.014+run*.21+shake*.16+kneel*.22+stroke*.095+dodgePose*.67-hit*.27
    const turn=.054+step*.184+.84*twist+.035*tremor
    const hipHeight=1.159-(.139-.049*cos(2*stride))*run-.086*stroke-.073*shake-.362*kneel-.28*dodgePose
    pelvis.position.set(.031*step+.012*tremor,mix(hipHeight,.217,fallen),.069*stroke-.14*kneel)
    pelvis.rotation.x=-PI*.486*fallen
    spine.rotation.set(lean,turn,.026*step+.024*tremor-.14*dodgePose-hit*.12,'YXZ')
    spine.position.y=.081+.009*breath
    head.rotation.set(-.022+shake*.18+kneel*.322+.019*breath+.021*tremor,
      -.72*turn+.097*sin(t*1.1)+.205*shake*sin(t*6.35),.031*sin(t*2)+.043*tremor)
    const blink=1-smooth(abs(t%4.37-2.89),.008,.112)
    eyelids.scale.y=max(.08,1+.231*shake-.927*blink-hit*.77-fallen)
    expression.position.y=.007*shake-.003*stroke+.001*breath
    locks.rotation.set(.089+run*.45+.07*sin(t*2)-lean*.52,.12*sin(t*2.8),.117*sin(t*2)-.22*turn)
    cape(t,run,turn,lean,wet,soiled,paperDoll)

    // Solve the two leg segments to the desired heel positions. A planted heel
    // stays at ground height while the other passes through its lifted phase.
    for (const {side,thigh,shin,foot} of legs) {
      const lift=max(0,side*sin(stride))*run
      const drop=hipHeight-.142-.348*lift
      const reach=side*(.116*(1-run)+.426*step+.204*stroke+.301*kneel+.24*dodgePose)
      const spread=.095+stroke*.059+shake*.033
      const length=Math.hypot(drop,reach,spread)
      const bend=Math.acos(min(1,length/1.049))
      const roll=side*Math.atan2(spread,drop)
      const pitch=-Math.atan2(reach,Math.hypot(drop,spread))-bend
      thigh.rotation.set(mix(pitch,-.081,fallen),0,roll,'ZXY')
      shin.rotation.x=mix(2*bend,.14,fallen)
      foot.rotation.set(-pitch-2*bend+.385*lift,side*(.205-.125*run),-roll,'XZY')
    }
    belt.tail.rotation.x=-.063-.467*run-.59*kneel-.21*stroke-.11*shake-abs(step)*.174
    belt.tail.rotation.z=.046*sin(t*3)+step*.14
    belt.equip(brief,wet,soiled)
    if (lamps.length) {
      lamps[0].visible=!!wet
      lamps[1].visible=!!soiled
      for (const light of lamps) light.scale.setScalar(1.22+.08*sin(t*8.1))
    }

    for (const {side,shoulder,elbow} of arms) {
      const swingArm=side<0 ? 1:0
      const lift=stroke*(swingArm ? 1.22:.14)+shake*.18
      shoulder.rotation.set(.176+.31*side*step-lift-.31*kneel,
        swingArm?twist*.46:0,side*(.314+.021*breath+.06*run+.091*stroke+.026*tremor),'YZX')
      elbow.rotation.set(-.55-.228*run-.432*kneel-.235*shake+.078*tremor+.062*step,
        0,-side*(.18+.266*shake+.72*kneel))
    }
    if (guard) orient(guard,-.104-.19*shake+.064*step,.52+.118*step+.133*twist,-.139+.054*step)
    const idlePitch=paperDoll ? .424 : isSquire ? .733 : 2.067
    const strikePitch=.349+1.542*swing
    orient(weapon,
      mix(idlePitch+.037*breath-.257*run-.263*shake+.053*tremor,strikePitch,stroke),
      mix(paperDoll ? -.324:-.77-.337*run,-1.739+3.198*swing,stroke),
      (paperDoll ? .35:.236)+twist*.533)
    weapon.visible=kneel<.31 && fallen<.45
    if (guard) guard.visible=weapon.visible
    // The inventory has a transparent canvas over its own illuminated backdrop.
    glow.visible=!paperDoll
    glow.opacity=.32+.118*breath+.45*stroke
    material.emissive.setRGB(.81*hit,.127*hit,.073*hit)
  }
  update()
  function dispose() {
    actor.skeleton.dispose()
    const materials=new Set()
    root.traverse(obj=>{
      if (obj.isMesh) obj.geometry.dispose()
      if (obj.material) materials.add(obj.material)
    })
    for (const mat of materials) mat.dispose()
  }
  return {root,update,dispose}
}
