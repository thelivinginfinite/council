import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const { sin, cos, PI } = Math
const TAU = PI * 2
const sides = [-1, 1]
const V = (...p) => new THREE.Vector3(...p)
const gold = 0xffb64d, gilt = 0xffdf8b, brass = 0xb56829, bronze = 0x67311e
const onyx = 0x162134, shale = 0x43526b, stone = 0x76869a
const ivory = 0xfff9df, teal = 0x078c91, silk = 0x0dbeb2
const ocean = 0x00434d, aqua = 0x38ffe9, fire = 0xff6415
const surface = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.47, metalness: 0.17, side: THREE.DoubleSide,
})
const light = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
const cache = new Map()

// Bake small details together once per independently animated component.
function part(parent, name, build, material = surface) {
  if (!cache.has(name)) {
    const pieces = []
    const add = (geo, paint, pos = [0, 0, 0], rotation) => {
      if (rotation?.isQuaternion) geo.applyQuaternion(rotation)
      else if (rotation) geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)))
      geo.translate(...pos)
      geo.deleteAttribute('uv')
      const g = geo.index ? geo.toNonIndexed() : geo
      if (!g.hasAttribute('color')) {
        const color = new THREE.Color(paint)
        const count = g.getAttribute('position').count
        const rgb = new Float32Array(count * 3)
        for (let i = 0; i < count; ++i) color.toArray(rgb, 3 * i)
        g.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
      }
      pieces.push(g)
    }
    build({
      add,
      box(paint, pos, size, spin, bevel) {
        add(bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new THREE.BoxGeometry(...size), paint, pos, spin)
      },
      rim(paint, pos, radius, width, spin = [PI / 2, 0, 0], arc = TAU) {
        add(new THREE.TorusGeometry(radius, width, 6, Math.max(12, Math.round(48 * arc / TAU)), arc), paint, pos, spin)
      },
      gem(paint, pos, radius, spin) {
        add(new THREE.OctahedronGeometry(1).scale(...radius), paint, pos, spin)
      },
      disc(paint, y, bottom, top, h, sides = 12) {
        const geometry = new THREE.CylinderGeometry(top, bottom, h, sides).toNonIndexed()
        geometry.computeVertexNormals()
        add(geometry, paint, [0, y, 0])
      },
      rod(paint, from, to, r, tip = r, count = 7) {
        const v = V(...to).sub(V(...from))
        const length = v.length()
        const center = V(...from).addScaledVector(v, 0.5)
        const spin = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), v.normalize())
        add(new THREE.CylinderGeometry(tip, r, length, count), paint, center.toArray(), spin)
      },
      wire(paint, points, radius) {
        const path = new THREE.CatmullRomCurve3(points.map(p => V(...p)))
        add(new THREE.TubeGeometry(path, 14, radius, 5), paint)
      },
    })
    cache.set(name, mergeGeometries(pieces))
  }
  const mesh = new THREE.Mesh(cache.get(name), material)
  mesh.receiveShadow = mesh.castShadow = material === surface
  parent.add(mesh)
  return mesh
}

let haze
function radiance(root, color, height, size) {
  if (!haze) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const context = canvas.getContext('2d')
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [stop, a] of [[0, 1], [0.14, 0.64], [0.28, 0.32], [0.56, 0.085], [1, 0]]) {
      gradient.addColorStop(stop, `rgba(255,255,255,${a})`)
    }
    context.fillStyle = gradient
    context.fillRect(0, 0, 128, 128)
    haze = new THREE.CanvasTexture(canvas)
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haze, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  glow.position.set(0, height + 0.2, 0.26)
  glow.scale.setScalar(size)
  root.add(glow)
  return glow
}

// One batch of small four-point stars, orbiting at different speeds.
function sparks(root, color) {
  const count = 24
  const pos = new THREE.BufferAttribute(new Float32Array(count * 6 * 3), 3)
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
    color, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  mesh.geometry.setAttribute('position', pos)
  mesh.geometry.boundingSphere = new THREE.Sphere(V(0, 1.6, 0), 2)
  root.add(mesh)
  return (time, active, tint) => {
    mesh.material.color.set(tint)
    for (let i = 0; i < count; i++) {
      const p = (i * 0.7321 + time * (0.23 + (i % 4) * 0.047)) % 1
      const angle = i * 2.4 + time * 0.88
      const r = (0.6 + 0.31 * sin(7.1 * i)) * (1.15 - 0.38 * p)
      const x = r * cos(angle), z = r * sin(angle), y = 0.84 + p * 1.83
      const d = (active ? 0.041 : 0.025) * sin(PI * p) * (0.78 + 0.5 * cos(i + time * 5))
      const j = i * 6
      pos.setXYZ(j, x - d, y, z)
      pos.setXYZ(j + 1, x, y + d * 2, z)
      pos.setXYZ(j + 2, x + d, y, z)
      pos.setXYZ(j + 3, x - d, y, z)
      pos.setXYZ(j + 4, x, y - d * 2, z)
      pos.setXYZ(j + 5, x + d, y, z)
    }
    pos.needsUpdate = true
  }
}

function coffer({ box, rod, rim, gem, wire }) {
  box(0x331622, [0, 0.45, 0], [2.12, 0.64, 1.14], null, 0.042)
  box(0x6a392b, [0, 0.81, 0], [2.21, 0.12, 1.21], null, 0.042)
  for (const y of [0.15, 0.68, 0.79, 0.859]) {
    box(y === 0.79 ? bronze : brass, [0, y, 0], [2.23, 0.051, 1.23])
    box(gold, [0, y + 0.015, 0], [2.245, 0.014, 1.235])
  }
  for (const s of sides) {
    const x = s * 1.027
    for (const k of sides) {
      const z = k * 0.552
      box(bronze, [x, 0.41, z], [0.157, 0.76, 0.153], null, 0.022)
      box(gold, [x, 0.44, z], [0.038, 0.73, 0.174])
      for (const y of [0.068, 0.65, 0.891]) {
        box(y === 0.65 ? brass : gold, [x, y, z], [0.195, 0.092, 0.181], null, 0.021)
        gem(gilt, [x, y, k * 0.647], [0.029, 0.029, 0.018])
      }
      gem(gilt, [x, 0.958, z], [0.09, 0.125, 0.09])
    }
    // Brass drop handles and carved field panels.
    rim(brass, [1.101 * s, 0.44, 0], 0.143, 0.03, [0, PI / 2, 0])
    gem(gold, [1.108 * s, 0.58, 0], [0.066, 0.077, 0.093])
    const px = 0.667 * s
    box(0x814735, [px, 0.42, 0.571], [0.494, 0.422, 0.032])
    box(0x45262b, [px, 0.42, 0.593], [0.439, 0.358, 0.018])
    gem(gold, [px, 0.42, 0.61], [0.097, 0.15, 0.052])
    gem(silk, [px, 0.42, 0.651], [0.047, 0.091, 0.022])
    for (const k of sides) {
      wire(gold, [[px, 0.26, 0.613], [px + k * 0.175, 0.42, 0.613], [px + k * 0.143, 0.544, 0.613],
        [px + k * 0.076, 0.48, 0.613], [px + k * 0.118, 0.438, 0.613]], 0.013)
      for (const y of [0.269, 0.571]) {
        gem(gilt, [px + k * 0.172, y, 0.619], [0.023, 0.023, 0.027])
      }
    }
  }
  // Teal altar cloth over the lid, with a pointed hanging hem.
  box(teal, [0, 0.901, 0], [0.76, 0.044, 1.301])
  box(teal, [0, 0.63, 0.642], [0.76, 0.57, 0.045])
  box(teal, [0, 0.4, 0.642], [0.495, 0.495, 0.037], [0, 0, PI / 4])
  for (const s of sides) {
    for (const x of [0.307, 0.362]) {
      box(x > 0.31 ? gold : gilt, [s * x, 0.927, 0], [0.017, 0.013, 1.3])
      box(gold, [s * x, 0.632, 0.671], [0.018, 0.592, 0.015])
    }
    rod(gold, [s * 0.31, 0.413, 0.674], [0, 0.095, 0.674], 0.014)
  }
  box(ivory, [0, 0.933, 0.103], [0.133, 0.022, 0.714])
  box(ivory, [0, 0.934, 0.103], [0.46, 0.024, 0.135])
  box(ivory, [0, 0.568, 0.676], [0.108, 0.458, 0.019])
  box(ivory, [0, 0.597, 0.677], [0.366, 0.108, 0.02])
  gem(gilt, [0, 0.113, 0.67], [0.048, 0.075, 0.034])

  // Separate folded linen packets with bound hems, a rolled blanket and vials.
  for (const s of sides) {
    for (let i = 0; i < (s < 0 ? 3 : 2); ++i) {
      const y = 0.957 + i * 0.118, x = s * 0.674 + 0.028 * sin(i * 3.79)
      box(i === 0 ? 0xc9bda9 : ivory, [x, y, 0.018], [0.57, 0.122, 0.703], [0, sin(i * 5.78) * 0.065, 0], 0.059)
      box(i === 0 ? 0xb7a594 : 0xdbcbae, [x, y, 0.37], [0.443, 0.012, 0.005])
      box(i === 0 ? ocean : teal, [x, y, 0.228], [0.58, 0.127, 0.039])
    }
    rod(ocean, [0, 1.004, -0.484], [0.903 * s, 1.004, -0.484], 0.115, 0.115, 12)
    for (const x of [0.216, 0.78]) {
      rod(gold, [s * x, 1.004, -0.484], [s * (x + 0.049), 1.004, -0.484], 0.121)
    }
    const vx = 0.673 + s * 0.127, z = -0.066 - s * 0.075
    rod(ocean, [vx, 1.139, z], [vx, 1.288, z], 0.074, 0.081)
    rod(silk, [vx, 1.288, z], [vx, 1.338, z], 0.081, 0.04)
    rod(gold, [vx, 1.338, z], [vx, 1.39, z], 0.046, 0.052)
    rim(gilt, [vx, 1.204, z], 0.074, 0.011)
  }
}

export function makeStation() {
  const root = new THREE.Group()
  part(root, 'coffer', coffer)
  const sign = part(root, 'sigil', ({ rod, box, gem, rim }) => {
    for (const s of sides) {
      for (const k of sides) {
        rod(aqua, [0, s * 0.557, 0], [k * 0.443, 0, 0], 0.024)
        rod(0xc2fff3, [0, s * 0.491, 0], [k * 0.385, 0, 0], 0.009)
      }
      gem(ivory, [0, s * 0.555, 0], [0.066, 0.113, 0.045])
      gem(aqua, [s * 0.438, 0, 0], [0.101, 0.057, 0.045])
      rim(0x399b94, [0, 0, -0.01], 0.384, 0.009, [0, 0, s * PI / 2 + 0.262], PI - 0.524)
    }
    box(0xc4fff3, [0, 0, 0], [0.104, 0.515, 0.079])
    box(0xc4fff3, [0, 0.015, 0], [0.444, 0.104, 0.08])
  }, light)
  sign.rotation.x = -0.52
  const glow = radiance(root, aqua, 1.98, 2.7)
  const drift = sparks(root, aqua)
  const update = (time, active) => {
    sign.position.set(0, 1.97 + 0.062 * sin(time * 1.88), -0.054)
    sign.scale.setScalar(active ? 1.12 + 0.08 * sin(time * 5) : 1)
    glow.position.y = sign.position.y + 0.19
    glow.material.opacity = (active ? 0.98 : 0.63) + 0.06 * sin(time * 3.5)
    drift(time, active, aqua)
  }
  update(0, false)
  return { root, update }
}

const radial = (angle, radius, y) => [radius * sin(angle), y, radius * cos(angle)]
const circle = (angle, radius, z = 0) => [radius * cos(angle), radius * sin(angle), z]

function plinth({ disc, rim, box, rod, gem }) {
  disc(onyx, 0.066, 1.095, 1.095, 0.132)
  disc(stone, 0.172, 1.095, 0.967, 0.083)
  disc(brass, 0.234, 0.97, 0.97, 0.065)
  disc(shale, 0.28, 0.986, 0.91, 0.058)
  disc(onyx, 0.386, 0.857, 0.804, 0.181)
  disc(shale, 0.493, 0.816, 0.92, 0.05)
  disc(brass, 0.539, 0.92, 0.92, 0.056)
  disc(stone, 0.604, 0.92, 0.77, 0.084)
  disc(onyx, 0.652, 0.75, 0.75, 0.068)
  disc(onyx, 0.698, 0.5, 0.342, 0.074)
  disc(brass, 0.751, 0.111, 0.071, 0.032)
  gem(gilt, [0, 0.775, 0], [0.061, 0.087, 0.061])
  rim(gold, [0, 0.735, 0], 0.329, 0.021)
  rim(gilt, [0, 0.696, 0], 0.464, 0.012)
  rim(gold, [0, 0.684, 0], 0.683, 0.018)
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU
    const spin = [0, a, 0]
    rod(i % 2 ? brass : gold, [0, 0.743, 0], radial(a, i % 2 ? 0.196 : 0.32, 0.743), 0.035, 0, 4)
    box(bronze, radial(a, 0.853, 0.399), [0.173, 0.239, 0.119], spin)
    box(gold, radial(a, 0.918, 0.399), [0.083, 0.268, 0.037], spin)
    box(brass, radial(a, 0.905, 0.168), [0.104, 0.145, 0.324], spin)
    gem(gilt, radial(a, 0.953, 0.406), [0.074, 0.114, 0.044], spin)
    const b = a + PI / 12
    gem(shale, radial(b, 0.807, 0.393), [0.092, 0.087, 0.068], [0, b, 0])
    box(gilt, radial(b, 0.591, 0.693), [0.018, 0.016, 0.116], [0, b, 0])
    if (!(i % 3)) {
      rod(brass, radial(b, 0.898, 0.222), radial(b, 0.927, 0.785), 0.185, 0.095, 4)
      rod(gilt, radial(b, 0.93, 0.752), radial(b, 0.975, 1.092), 0.101, 0, 4)
      gem(gold, radial(b, 0.926, 0.713), [0.164, 0.184, 0.139], [0, b, 0])
      gem(onyx, radial(b, 1.041, 0.715), [0.083, 0.103, 0.047], [0, b, 0])
    }
  }
}

function armillary(level, { box, gem, rod, rim }) {
  const radius = [0.984, 0.836, 0.696][level]
  const thickness = [0.04, 0.032, 0.023][level]
  rim(level ? brass : gold, [0, 0, 0], radius, thickness, [])
  for (const s of sides) {
    rim(level ? gold : gilt, [0, 0, 0.019 * s], radius + s * thickness * 0.71, 0.01, [])
  }
  for (let i = 0; i < 32; i++) {
    const a = TAU * i / 32
    const spin = [0, 0, a]
    if (!level) {
      box(i % 2 ? gold : gilt, circle(a, radius, 0.04), [i % 2 ? 0.054 : 0.102, 0.014, 0.017], spin)
    }
    if (i % 4) continue
    const cardinal = i % 8 === 0
    const r = cardinal ? 0.087 : 0.054
    gem(bronze, circle(a, radius), [r, r * 1.17, r], spin)
    gem(gilt, circle(a, radius), [r * 1.23, r * 0.72, r * 1.11], spin)
    if (level === 0) {
      const reach = radius + (cardinal ? 0.199 : 0.129)
      rod(gold, circle(a, radius), circle(a, reach), r * 0.84, 0, 4)
      if (cardinal) {
        for (const k of sides) {
          rod(gilt, circle(a + 0.085 * k, radius), circle(a + 0.103 * k, reach - 0.08), 0.034, 0, 4)
        }
      }
    }
  }
}

// Alternating triangular facets and a white-hot waist keep the crystal
// legible through the rings from every angle.
function shard({ add, gem, rod }, active) {
  const colors = active
    ? [0x1379d6, 0x24e4fb, 0xb9fff5, 0xffffff, 0x89fff9]
    : [0xec2510, 0xff7213, 0xffde43, 0xfffece, 0xff9e24]
  const points = [], ink = []
  const facet = (a, b, c, x, y, z) => {
    points.push(...a, ...b, ...c)
    for (const shade of [x, y, z]) ink.push(...new THREE.Color(colors[shade]).toArray())
  }
  for (let i = 0; i < 6; ++i) {
    const a = i * TAU / 6, b = (i + 1) * TAU / 6
    const p = radial(a, 0.338, 0.057), q = radial(b, 0.338, 0.057)
    const u = radial(a, 0.318, -0.083), v = radial(b, 0.318, -0.083)
    facet([0, 0.682, 0], p, q, 1, i % 2 ? 0 : 2, i % 2 ? 1 : 3)
    facet(p, q, u, 2, 3, 3)
    facet(u, v, q, 3, 2, 3)
    facet([0, -0.643, 0], u, v, 0, i % 2 ? 3 : 1, i % 2 ? 2 : 0)
    rod(colors[2], [0, 0.682, 0], p, 0.004, 0.008, 4)
    gem(colors[i % 2 ? 2 : 1], radial(a, 0.432, i % 2 ? 0.123 : -0.183), [0.029, 0.097, 0.04])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(ink, 3))
  g.computeVertexNormals()
  add(g)
}

export function makeSeal() {
  const root = new THREE.Group()
  part(root, 'plinth', plinth)
  const rings = [0, 1, 2].map(i => part(root, `orbit${i}`, d => armillary(i, d)))
  const crystal = [false, true].map(value => part(root, `shard${value}`, d => shard(d, value), light))
  const glow = radiance(root, fire, 1.95, 2.94)
  const drift = sparks(root, 0xffbb61)
  const update = (time, active) => {
    const y = 1.969 + 0.039 * sin(time * 1.8)
    for (const ring of rings) ring.position.y = y
    rings[0].rotation.set(-0.51 + 0.22 * sin(time * 0.6), 0.25 * cos(time * 0.7), time * 0.145)
    rings[1].rotation.set(0.78 + time * 0.41, 0.58, time * -0.34)
    rings[2].rotation.set(0.33, 1.42 - time * 0.6, 0.29 + time * 0.46)
    crystal[0].visible = !active
    crystal[1].visible = !!active
    const core = active ? crystal[1] : crystal[0]
    core.position.y = y + 0.07 * sin(time * 2.2)
    core.rotation.y = -time * 1.4
    glow.position.y = core.position.y + 0.24
    glow.material.color.set(active ? aqua : fire)
    glow.material.opacity = 0.82 + 0.09 * sin(time * 5) + 0.056 * sin(time * 11)
    drift(time, active, active ? aqua : 0xffbb61)
  }
  update(0, false)
  return { root, update }
}
