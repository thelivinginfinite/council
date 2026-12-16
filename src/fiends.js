import * as THREE from 'three'

// A single skin per member of the Hollow Choir. The palette is also its UV atlas.
// Each entry is albedo, roughness, metallic fraction and linear emission.
const palette = {
  void:    [0x130e20, .97, .00],
  shadow:  [0x271933, .87, .05],
  cloth:   [0x522041, .83, .06],
  wine:    [0x902644, .79, .05],
  lining:  [0xbd4551, .72, .07],
  iron:    [0x343044, .56, .35],
  steel:   [0x64566a, .45, .35],
  brass:   [0x9f5935, .47, .43],
  gilt:    [0xe7a65b, .42, .41],
  edge:    [0xffda91, .38, .32],
  bone:    [0xc6af97, .56, .15],
  ivory:   [0xf9e7cc, .52, .09],
  coal:    [0x6f1023, .64, .23, [40, 1, 2]],
  ember:   [0xe22419, .55, .20, [190, 4, 0]],
  flame:   [0xff7e27, .42, .16, [255, 50, 2]],
  star:    [0xffdb72, .41, .12, [255, 166, 51]],
}
const swatches = Object.values(palette)
const paint = Object.fromEntries(Object.keys(palette).map((name, i) => [
  name, { color: new THREE.Color(palette[name][0]), u: (i + .5) / swatches.length },
]))
function lookup(map) {
  const data = new Uint8Array(swatches.flatMap(s => [...map(s), 255]))
  const tex = new THREE.DataTexture(data, swatches.length, 1)
  tex.needsUpdate = true
  return tex
}
const surface = lookup(([, r, m]) => [0, r * 255, m * 255])
const heat = [0, .12, .3, .6, 1].map(f =>
  lookup(([, , , light = [0, 0, 0]]) =>
    light.map((c, i) => Math.min(255, c + [215, 92, 53][i] * f))))

const side = [-1, 1]
const tau = 2 * Math.PI
const { sin, cos } = Math
const mix = (a, b, t) => a + t * (b - a)
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const minus = (a, b) => add(a, b, -1)
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
]
const unit = p => add([0, 0, 0], p, 1 / (Math.hypot(...p) || 1))

// Bake the armor and cloth panels in the bind pose. All coordinates passed to
// a sculpting helper are local to the active joint, measured in its own scale.
class Sculpt {
  joints = {}
  vertices = []
  colors = []
  uv = []
  indices = []
  weights = []

  joint(name, parent, offset, scale = 1) {
    const base = this.joints[parent]
    const pos = add([0, 0, 0], offset, base?.scale ?? 1)
    this.active = this.joints[name] = {
      parent, pos, scale: scale * (base?.scale ?? 1),
      center: add(pos, base?.center ?? [0, 0, 0]), id: Object.keys(this.joints).length,
    }
  }

  tri(material, a, b, c) {
    const { color, u } = paint[material]
    const { center, scale, id } = this.active
    for (const point of [a, b, c]) {
      this.vertices.push(...add(center, point, scale))
      this.colors.push(color.r, color.g, color.b)
      this.uv.push(u, .5)
      this.indices.push(id, 0, 0, 0)
      this.weights.push(1, 0, 0, 0)
    }
  }

  quad(m, a, b, c, d) {
    this.tri(m, a, b, c)
    this.tri(m, a, c, d)
  }

  fan(m, ring, peak) {
    ring.forEach((p, i) => this.tri(Array.isArray(m) ? m[i % m.length] : m, p, ring[(i + 1) % ring.length], peak))
  }

  join(m, a, b) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      this.quad(m, a[i], a[j], b[j], b[i])
    }
  }

  // Elliptical profiles [height, x radius, z radius, z offset, x offset].
  mail(m, profile, n = 8) {
    let prev
    profile.forEach(([y, rx, rz, z = 0, x = 0], i) => {
      const ring = Array.from({ length: n }, (_, j) => {
        const a = tau * j / n
        return [x + sin(a) * rx, y, z + cos(a) * rz]
      })
      const band = Array.isArray(m) ? m[Math.max(0, i - 1)] : m
      if (prev) this.join(band, prev, ring)
      if (!i || i === profile.length - 1) this.fan(band, ring, [x, y, z])
      prev = ring
    })
  }

  // Tapered rails, bones and swept horns. Each point ends in a radius.
  tine(m, path, n = 5) {
    let prev, right
    path.forEach((p, i) => {
      const tangent = unit(minus(path[i + 1] || p, path[i - 1] || p))
      if (!right) right = Math.abs(tangent[2]) < .9 ? [0, 0, 1] : [1, 0, 0]
      const up = unit(cross(tangent, right))
      right = cross(up, tangent)
      const band = Array.isArray(m) ? m[Math.max(0, i - 1)] : m
      if (!p[3]) {
        this.fan(band, prev, p)
        return
      }
      const ring = Array.from({ length: n }, (_, j) =>
        add(add(p, right, p[3] * cos(tau * j / n)), up, p[3] * sin(tau * j / n)))
      if (prev) this.join(band, prev, ring)
      else this.fan(band, ring, p)
      if (i === path.length - 1) this.fan(band, ring, p)
      prev = ring
    })
  }

  jewel(x, y, z, w, h, d, m = 'flame', light = 'star') {
    const border = [[x, y+h, z], [x+w, y, z], [x, y-h, z], [x-w, y, z]]
    this.fan([light, m, m, light], border, [x, y, z+d])
    this.fan(m, border, [x, y, z-d])
  }

  finish() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.indices, 4))
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4))
    geo.computeVertexNormals()
    return { geo, joints: this.joints }
  }
}

// Deeply pleated, split vestments, each panel with a torn and gilded hem.
function vestment(g, length, width, depth, trail, n, noble) {
  const waist = .56 * width
  const folds = [.93, .71, 1, .86, .69, .98, .78]
  for (let i = 0; i < n; i++) {
    const a = tau * i / n
    const b = tau * (i + 1) / n
    const p = (angle, t, r) => [
      r * sin(angle) * mix(waist, width, t),
      -length * t,
      r * cos(angle) * depth * mix(.66, 1, t) - t * t * trail,
    ]
    const h = folds[i % folds.length]
    const c = (a + b) / 2
    const a0 = p(a, 0, 1), b0 = p(b, 0, 1), c0 = p(c, 0, 1.09)
    const a1 = p(a, .42, 1), b1 = p(b, .42, 1), c1 = p(c, .42, 1.16)
    const a2 = p(a + .05, h * .79, 1), b2 = p(b - .05, h * .87, 1)
    const tip = p(c + sin(i * 4) * .1, h, 1.21)
    const shade = i % 3 ? 'cloth' : 'wine'
    const dark = i % 3 ? 'shadow' : 'cloth'
    g.quad(shade, a0, c0, c1, a1)
    g.quad(dark, c0, b0, b1, c1)
    g.quad(shade, a1, c1, tip, a2)
    g.quad(dark, c1, b1, b2, tip)
    if (noble || !(i % 3)) {
      const inset = add(tip, minus(c1, tip), .1)
      inset[0] += .012 * sin(c)
      inset[2] += .012 * cos(c)
      g.tri(noble ? 'gilt' : 'lining', a2, tip, inset)
      g.tri(noble ? 'brass' : 'wine', inset, tip, b2)
    }
  }
}

function cuirass(g, heavy, noble) {
  g.mail(['iron', 'gilt', 'iron', 'steel', 'iron', 'brass'], [
    [-.57, .282, .193], [-.47, .271, .176], [-.426, .28, .181],
    [-.21, .318, .215], [.07, .484, .259], [.227, .415, .23], [.281, .208, .176],
  ])
  g.mail(['cloth', 'wine', 'lining'], [[.11, .43, .258, -.04], [.23, .483, .26, -.06],
    [.31, .37, .232, -.05], [.325, .35, .22, -.05]])
  for (const s of side) {
    // V-shaped rib plates around a suspended heart.
    for (let k = 0; k < 3; k++) {
      const y = .134 - k * .139
      const w = .446 - k * .067
      const d = .305 - k * .022
      g.fan([noble ? 'bone' : 'brass', heavy ? 'steel' : 'iron', noble ? 'edge' : 'brass', 'iron'], [
        [s*.064, y-.136, d], [s*w, y+.089, .045],
        [s*w*.78, y-.03, .153], [s*.065, y-.23, d],
      ], [s*w*.5, y-.061, d+.012])
      if (k === 0 || noble) g.tine('gilt', [[s*.08, y-.13, d+.015, .019], [s*w, y+.093, .056]], 4)
    }
    g.tine(['brass', 'gilt'], [[s*.02, -.413, .221, .043], [s*.22, -.35, .136, .03], [s*.27, -.276, .078]])
    g.tine('brass', [[s*.03,-.243,-.217,.025], [s*.192,-.099,-.22,.035], [s*.343,.111,-.204]], 4)
    if (heavy || noble) {
      g.tine(['brass', 'gilt'], [[s*.078,-.317,-.182,.027],
        [s*.24,-.152,-.176,.039], [s*.413,.131,-.142]], 4)
      g.jewel(s*.273, .177, -.237, .061, .078, .036, 'brass', 'gilt')
    }
  }
  g.jewel(0, -.034, .324, .153, .298, .066, 'brass', 'edge')
  g.jewel(0, -.034, .373, .104, .199, .098, 'ember', 'flame')
  g.jewel(0, -.012, .458, .043, .122, .045)
  g.jewel(0, -.478, .213, .103, .125, .042, 'gilt', 'edge')
  // A second ember visible from the rear when the party is being chased.
  g.jewel(0, .021, -.265, .165, .254, .086, 'gilt', 'brass')
  g.jewel(0, .021, -.332, .101, .153, .047, 'ember', 'flame')
}

function mask(g, heavy, noble) {
  // Recessed face, split brow, and a narrow pointed death mask.
  g.mail(['iron', 'void', 'void', 'iron', 'brass'], [
    [-.231, .08, .105, .041], [-.122, .17, .191], [.047, .191, .185],
    [.166, .192, .184], [.238, .127, .11, -.027], [.259, .067, .062, -.047],
  ])
  for (const s of side) {
    g.fan(['star', 'flame', 'ember'], [[s*.013, -.021, .229], [s*.179, .048, .164],
      [s*.11, -.044, .202]], [s*.086, -.01, .238])
    g.fan([heavy ? 'steel' : 'ivory', 'brass', !noble && !heavy ? 'bone' : 'gilt', 'edge'], [
      [0, .266, .089], [s*.225, .14, .065], [s*.157, .055, .171], [0, -.001, .238],
    ], [s*.084, .123, .234])
    g.fan(['bone', 'brass', heavy ? 'gilt' : 'ivory', 'iron'], [
      [s*.171, .016, .166], [s*.189, -.081, .107], [s*.071, -.267, .189],
      [s*.047, -.064, .205],
    ], [s*.105, -.112, .216])
    g.tine('edge', [[s*.057, -.093, .207, .021], [s*.022, -.259, .224]], 4)
  }
  g.fan(['edge', 'brass', 'bone', 'ivory'], [[0, .283, .08], [.043, .093, .231],
    [0, -.128, .278], [-.043, .093, .231]], [0, .083, .269])
  g.jewel(0, .143, .242, .035, .069, .03, 'ember', 'flame')
  if (noble) {
    // Enamel mitre, flanked by two branched antlers.
    for (const s of side) {
      g.fan(['ivory', 'bone', 'gilt', 'brass'], [
        [0,.566,-.084], [s*.148,.268,-.103], [s*.173,.089,.091], [0,.12,.241],
      ], [s*.091,.272,.127])
      g.tri('brass', [0,.566,-.084], [s*.171,.133,-.112], [0,.04,-.2])
      g.tine('edge', [[0,.138,.231,.018], [s*.12,.29,.111,.021], [0,.566,-.084]], 4)
    }
    g.tine(['flame', 'star'], [[0,.128,.227,.031],[0,.281,.141,.035],[0,.564,-.084]], 4)
  } else if (heavy) {
    // A split, ridged helm with a narrow furnace grate across the jaw.
    for (const s of side) {
      g.fan(['brass','gilt','steel','iron'], [
        [0,.376,.013], [s*.096,.176,-.142], [s*.118,.15,.113], [0,.032,.263],
      ], [s*.054,.231,.132])
      g.fan(['brass','iron','steel','iron'], [
        [0,-.09,.277], [s*.129,-.072,.207], [s*.11,-.233,.167], [0,-.283,.213],
      ], [s*.072,-.144,.258])
      g.tine('ember', [[s*.053,-.106,.271,.013], [s*.036,-.246,.229]], 4)
    }
    g.tine(['ember','flame'], [[0,.165,-.156,.022],[0,.36,.017,.027],[0,.099,.256]],4)
  } else {
    // An open cowl, with the peak swept back and the front edge cut to an arch.
    const hood = [[-.23,.344,.298], [.004,.287,.274], [.213,.221,.218], [.313,.058,.118]]
    let previous
    hood.forEach(([y, w, d], i) => {
      const layer = Array.from({ length: 11 }, (_, j) => {
        const a = mix(.79, tau-.79, j/10)
        return [sin(a)*w, y, cos(a)*d-.014]
      })
      if (previous) {
        for (let j = 0; j < 10; j++) g.quad(i === 1 ? 'shadow' : 'cloth', previous[j], previous[j+1], layer[j+1], layer[j])
        for (const j of [0, 10]) g.tine('brass', [[...previous[j], .019], [...layer[j], .019]], 4)
      }
      previous = layer
    })
    g.fan('wine', previous, [0, .351, -.172])
    g.tine('brass', [[0,.321,-.154,.024],[0,.246,-.253,.017],[0,-.04,-.294]],4)
  }
  for (const s of side) {
    if (noble) {
      g.tine(['brass', 'gilt', 'brass', 'edge'], [[s*.142,.095,0,.083], [s*.295,.217,-.061,.066],
        [s*.45,.285,-.049,.052], [s*.536,.456,.021,.032], [s*.49,.623,.113]])
      g.tine(['gilt','edge'], [[s*.308,.231,-.049,.038], [s*.322,.424,-.03,.025], [s*.272,.566,.048]])
      g.tine(['gilt','flame'], [[s*.482,.343,.016,.028], [s*.643,.385,.04,.018], [s*.71,.49,.08]])
      g.jewel(s*.5,.622,.115,.031,.082,.042,'flame','star')
    } else if (heavy) {
      g.tine(['brass', 'gilt', 'iron', 'brass'], [[s*.143,.014,0,.107], [s*.277,.012,.026,.108],
        [s*.359,.101,.002,.086], [s*.409,.225,-.043,.053], [s*.385,.397,-.084]])
    } else {
      g.tine(['brass','gilt'], [[s*.184,.028,.102,.057], [s*.298,.154,.048,.043], [s*.36,.323,-.023]])
    }
  }
}

function gauntlet(g, s, heavy, noble) {
  g.joint('arm'+s, 'chest', [s*(heavy ? .483 : .444), .111, 0], heavy ? 1.16 : 1)
  g.mail(['iron', 'brass', 'cloth'], [[-.443,.08,.094], [-.322,.107,.103],
    [-.26,.123,.125], [.043,.155,.143]])
  if (heavy) {
    g.mail(['brass', 'iron', 'gilt', 'steel', 'iron', 'brass'], [
      [-.197,.205,.208], [-.161,.236,.228], [-.09,.211,.225], [-.049,.274,.291],
      [.057,.271,.268], [.167,.18,.205], [.195,.092,.102],
    ])
    for (let i = -1; i <= 1; i++) {
      const x = (i ? .082 : .138) * s
      const z = .117*i
      g.tine(['brass', 'ember', 'flame'], [[x,.12,z,.086], [x*1.48,.214,z*1.27,.069],
        [x*1.76,.305,z*1.63,.038], [x*2.3,i ? .372 : .473,z*2.1]], 5)
    }
    g.jewel(s*.075, .014, .269, .073, .105, .038, 'ember', 'gilt')
  } else {
    g.mail(['cloth', 'brass', noble ? 'gilt' : 'iron', 'brass'], [
      [-.181,.151,.168], [-.059,.189,.214], [-.018,.208,.214],
      [.092,.172,.169], [.144,.091,.105],
    ])
    g.tine(['brass', noble ? 'edge' : 'bone'], [[s*.071,.072,0,.097],
      [s*.178,.181,-.012,.056], [s*.268,.32,-.05]])
    g.tri('cloth', [s*.16,0,-.102], [s*.221,-.752,-.325], [s*.026,-.08,-.132])
    g.tri('wine', [s*.16,0,-.102], [s*.185,-.531,-.168], [s*.155,-.175,-.054])
  }
  g.joint('elbow'+s, 'arm'+s, [0, -.408, 0], heavy ? 1.15 : 1)
  g.mail(['iron', 'gilt', 'steel', 'iron', 'brass'], [
    [-.473,.076,.081], [-.315,.109,.104], [-.276,.111,.123],
    [-.106,.145,.137], [-.052,.148,.151], [.039,.088,.082],
  ], 6)
  g.tine(['brass', 'gilt'], [[s*.103,-.183,0,.057],[s*.181,-.065,0,.053],[s*.223,.126,-.102]], 4)
  g.jewel(0, -.167, .12, .06, .148, .031, 'brass', 'edge')
  for (let i = -1; i <= 1; i++) {
    const x = i * .061
    g.tine([heavy ? 'steel' : 'bone', heavy ? 'brass' : 'ivory', 'edge'], [
      [x,-.394,.017,.038], [1.39*x,-.508,.046,.035], [1.54*x,-.594,.129,.025],
      [1.12*x,heavy ? -.61 : -.773,heavy ? .19 : .279],
    ], 4)
  }
  g.tine('bone', [[-s*.048,-.381,.038,.035], [-s*.124,-.437,.107,.022], [-s*.096,-.496,.193]], 4)
}

const sole = { y: -.503, xRadius: .147, zRadius: .234, zCenter: .062 }
function greave(g, s) {
  g.joint('hip'+s, 'chest', [s*.213,-.51,0])
  g.mail(['iron','brass','steel'], [[-.52,.097,.124],[-.274,.134,.142],
    [-.232,.163,.181],[.05,.137,.131]])
  g.joint('knee'+s, 'hip'+s, [0,-.441,.016])
  g.mail(['brass','iron','gilt','iron','steel','brass'], [
    [sole.y,sole.xRadius,sole.zRadius,sole.zCenter],[-.45,.158,.242,.062],[-.349,.112,.136],
    [-.312,.123,.138],[-.088,.159,.16],[.024,.187,.183],[.072,.15,.152],
  ])
  g.jewel(0, -.07, .16, .134, .235, .062, 'brass', 'gilt')
  g.jewel(0, -.041, .214, .071, .112, .051, 'iron', 'steel')
}

// Each primary feather is a broken blade. A thin fiery edge follows the torn
// vane, with a second row of coverts overlapping the roots from the front.
function seraphWing(g, s) {
  g.joint('wing'+s, 'chest', [s*.248,.076,-.16])
  const point = (x, y, z) => [x*s, y, z]
  const root = point(0,0,0)
  for (let row = 0; row < 2; row++) {
    const count = row ? 7 : 11
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1)
      const a = 1.44 - t * 1.42
      const reach = (row ? 1.15 : 2.1) * (1 - .47*t) * (i % 3 === 1 ? .88 : 1)
      const q = (along, across, raise) => {
        const x = along * reach * sin(a) + across * cos(a) + .313*along
        const y = -along * reach * cos(a) + across * sin(a) + .926 * (1-t) * along**2
        return point(x, y, (row ? .131 : -.103) - .52*along + raise)
      }
      const tip = q(1,0,0)
      const ridge = q(.56,0,.116)
      const edge = q(.74,.097,0)
      const barb = q(.64,-.141,0)
      const tear = q(.78,-.037,.041)
      g.fan([row ? 'gilt' : 'cloth', 'iron', 'wine', row ? 'brass' : 'shadow', 'iron'],
        [root, edge, tip, tear, barb], ridge)
      const split = q(.75,.013,.14)
      g.tri(row ? 'brass' : 'ember', edge, tip, split)
      g.tri(row ? 'edge' : 'flame', edge, tip, q(.72,.072,.056))
      g.tri(row ? 'coal' : 'flame', barb, tip, tear)
      if (!row) {
        g.tri('ember', ridge, tear, split)
        g.tri('flame', split, q(.572,.024,.143), ridge)
        g.tri('star', split, q(.666,.027,.133), q(.636,.043,.158))
      }
      g.tri(row ? 'gilt' : 'lining', root, ridge, q(.377,.037,.104))
    }
  }
  g.tine(['iron','gilt','brass','edge'], [[0,0,0,.113], [s*.461,.239,-.142,.131],
    [s*.887,.421,-.243,.083], [s*1.359,.469,-.427,.057], [s*1.945,.636,-.627]])
  for (let i = 0; i < 4; i++) {
    const x = .471 + i*.213
    const y = .218 + i*.064
    g.tine(['brass','flame'], [[s*x,y,-.33*x,.084], [s*(x+.068),y+.174,-.4*x,.044],
      [s*(x+.059), y+.33-i*.023,-.48*x]])
  }
}

function nimbus(g) {
  g.joint('halo', 'chest', [0, .376, -.355], .896)
  const ray = (a, r, z = 0) => [r*sin(a), r*cos(a), z]
  for (let i = 0; i < 64; i++) {
    const a = tau * i/64
    const b = tau * (i+1)/64
    g.quad('gilt', ray(a,.661), ray(a,.691), ray(b,.691), ray(b,.661))
    if (i % 8) g.quad('flame', ray(a,.628), ray(a,.647), ray(b,.647), ray(b,.628))
    if (i % 4) continue
    const major = i % 8 === 0
    const border = [ray(a,.571), ray(a+.049,.678), ray(a,major ? .866 : .783), ray(a-.049,.678)]
    g.fan(['gilt', 'star', 'brass', 'ember'], border, ray(a,.686,.023))
  }
}

const designs = new Map()
function design(kind) {
  if (designs.has(kind)) return designs.get(kind)
  const heavy = kind === 'sentinel', noble = kind === 'prelate'
  const g = new Sculpt()
  const height = noble ? 2.54 : heavy ? 1.85 : 1.393
  const scale = noble ? 1.49 : heavy ? 1.235 : .918
  g.joint('chest', null, [0, height, 0], scale)
  cuirass(g, heavy, noble)
  g.joint('head', 'chest', [0, heavy ? .347 : .404, .141], heavy ? .971 : 1)
  mask(g, heavy, noble)
  g.joint('robes', 'chest', [0,-.487,0])
  if (heavy) vestment(g, .504, .527, .421, .014, 10, false)
  else if (noble) vestment(g, 1.128, .655, .481, .207, 15, true)
  else vestment(g, .943, .456, .327, .46, 9, false)
  for (const s of side) {
    gauntlet(g, s, heavy, noble)
    if (heavy) greave(g, s)
    if (noble) seraphWing(g, s)
  }
  if (noble) nimbus(g)
  const result = g.finish()
  designs.set(kind, result)
  return result
}

export function makeFiend(kind = 'wraith') {
  const heavy = kind === 'sentinel', noble = kind === 'prelate'
  const { geo, joints } = design(kind)
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, metalness: 1, roughness: 1,
    metalnessMap: surface, roughnessMap: surface, emissiveMap: heat[0], emissive: 0xffffff,
  })
  const root = new THREE.Group()
  const body = new THREE.SkinnedMesh(geo, material)
  body.castShadow = true
  body.receiveShadow = true
  root.add(body)
  const bones = {}
  for (const [name, data] of Object.entries(joints)) {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.fromArray(data.pos)
    bones[name] = bone
    ;(bones[data.parent] ?? body).add(bone)
  }
  body.bind(new THREE.Skeleton(Object.values(bones)))
  const height = joints.chest.pos[1]
  const radius = noble ? 4.8 : heavy ? 2.5 : 1.8
  body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height, 0), radius)

  const phase = Math.random() * tau
  let stride = phase, walk = 0
  const localUp = new THREE.Vector3()
  const inverse = new THREE.Quaternion()

  // Project world up into each greave and find the support point of its sole.
  // This keeps the planted foot grounded through a stride or a deep lunge.
  function stance() {
    let lowest = Infinity
    for (const s of side) {
      const hip = bones['hip'+s], knee = bones['knee'+s]
      localUp.set(0,1,0).applyQuaternion(inverse.copy(bones.chest.quaternion).invert())
      let y = hip.position.dot(localUp)
      localUp.applyQuaternion(inverse.copy(hip.quaternion).invert())
      y += knee.position.dot(localUp)
      localUp.applyQuaternion(inverse.copy(knee.quaternion).invert())
      const reach = Math.hypot(localUp.x*sole.xRadius, localUp.z*sole.zRadius)
      y += joints.chest.scale * (localUp.y*sole.y + localUp.z*sole.zCenter - reach)
      lowest = Math.min(lowest, y)
    }
    return -lowest - .004
  }

  function update(dt, { time = 0, moving = false, attack = 0, hit = 0, death = 0 } = {}) {
    const t = time + phase
    walk = mix(walk, moving ? 1 : 0, 1 - Math.exp(-12 * dt))
    stride += dt * (heavy ? 8 : 6) * Math.max(.2, walk)
    const step = sin(stride)*walk
    const float = sin(2.77*t)
    // A slow gather, a much faster downstroke, then recovery.
    const gather = Math.sin(Math.PI * Math.min(1, attack / .59))
    const strike = Math.max(0, attack < .65 ? (attack-.442)/.208 : (1-attack)/.35)
    const fall = death * death
    const blow = strike * strike
    body.visible = death < 1
    body.scale.setScalar(Math.max(.001, 1 - fall))
    body.position.y = death * (1-death) * .8
    const chest = bones.chest
    if (!heavy) chest.position.y = height + .071*float + gather*.042 - blow*.081 + .108*hit
    chest.position.z = (heavy ? .158 : .336) * blow - .098 * gather - .083 * hit
    chest.rotation.set(
      .043 + .08*walk + .21*blow - .128*gather - .23*hit + .81*fall,
      (heavy ? step : float)*.083 + (noble ? 0 : .42*gather - .39*blow),
      (heavy ? step : cos(t*2.2))*.042 + death*.32,
    )
    bones.head.rotation.set(-.19 - .16*gather + .21*blow + .043*sin(t*3), -.58*chest.rotation.y, .053*cos(t*2))
    bones.robes.rotation.set(.031 + .06*cos(3*t) + walk*(heavy ? .02 : .265), .09*float, -.066*cos(t*2.21))
    for (const s of side) {
      const swing = noble || s === -1
      const spread = noble ? .686 : heavy ? .178 : .322
      const arm = bones['arm'+s]
      const elbow = bones['elbow'+s]
      const wave = sin(2.46*t+s*.57)
      const reach = swing ? spread + (noble ? -.13 : .18) : 0
      arm.rotation.set(
        (heavy ? .187 + step*s*.43 : .18 + wave*.142) - (swing ? 1.48*blow : -.132*blow) - .36*death,
        s*(.176*gather - .26*blow),
        s*(spread + .05*wave + (swing ? 1.34*gather : .17*gather) - reach*blow + .82*death),
      )
      elbow.rotation.set(-.563 + .13*wave - .66*gather + .34*blow, -.13*s, -.157*s)
      if (heavy) {
        bones['hip'+s].rotation.set(-s*step*.485-.084-.26*blow, .122*s, .126*s)
        bones['knee'+s].rotation.x = .106 + .48*Math.max(0, s*cos(stride))*walk + .39*blow
      }
      if (noble) {
        bones['wing'+s].rotation.set(.016 + .047*float, s*(.21 + .203*float + .317*gather - .47*blow),
          s*(.057*cos(2.77*t) + .28*gather - .186*blow - .742*fall))
      }
    }
    if (heavy) chest.position.y = stance()
    if (noble) bones.halo.rotation.set(-.397, 0, .31*t)
    material.emissiveMap = heat[Math.min(4, Math.round(4 * Math.max(hit, Math.sin(death*Math.PI))))]
    material.emissiveIntensity = 1.14 + .156*sin(4.18*t) + .78*gather
  }
  update(0)
  function dispose() {
    body.skeleton.dispose()
    material.dispose()
  }
  return { root, update, dispose }
}
