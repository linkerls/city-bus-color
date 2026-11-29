import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Color, Vehicle } from './rules'

export const palette = {
  red: { name: '红色', icon: '●', body: '#ef5145', light: '#ffb4a0', dark: '#7e2529' },
  blue: { name: '蓝色', icon: '▲', body: '#2399f2', light: '#9edbff', dark: '#194477' },
  lime: { name: '青绿', icon: '◆', body: '#8ccc2f', light: '#dcf982', dark: '#3f5b26' },
  yellow: { name: '黄色', icon: '★', body: '#ffc039', light: '#ffe7a0', dark: '#845018' },
  purple: { name: '紫色', icon: '■', body: '#8959ec', light: '#d9b9ff', dark: '#523083' },
  pink: { name: '粉色', icon: '✦', body: '#ed60a4', light: '#ffc4e6', dark: '#802c58' },
} satisfies Record<Color, { name: string; icon: string; body: string; light: string; dark: string }>

const boxCache = new Map<string, T.BufferGeometry>()
const materialCache = new Map<string, T.MeshStandardMaterial>()

export function material(color: string): T.MeshStandardMaterial {
  let result = materialCache.get(color)
  if (!result) {
    result = new T.MeshStandardMaterial({ color, roughness: .39, metalness: .03 })
    materialCache.set(color, result)
  }
  return result
}

export function box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, radius = .07) {
  const key = [w, h, d, radius].join(',')
  let geometry = boxCache.get(key)
  if (!geometry) {
    geometry = radius > 0 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d)
    boxCache.set(key, geometry)
  }
  const item = new T.Mesh(geometry, material(color))
  item.position.set(x, y, z)
  return item
}

let textureDetail = 1

export function setTextureDetail(anisotropy: number) {
  textureDetail = Math.min(8, anisotropy)
}

function decalTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = textureDetail
  return texture
}

const roofTextures = new Map<string, T.CanvasTexture>()
const roofPlane = new T.PlaneGeometry(.54, .99)

function roofTexture(color: Color, remaining: number) {
  const key = `${color}/${remaining}`
  let result = roofTextures.get(key)
  if (!result) {
    const paint = palette[color]
    result = decalTexture(256, 400, ctx => {
      ctx.scale(2, 2)
      const enamel = ctx.createLinearGradient(0, 0, 120, 170)
      enamel.addColorStop(0, paint.dark)
      enamel.addColorStop(1, '#142736')
      ctx.fillStyle = enamel
      ctx.beginPath()
      ctx.roundRect(4, 5, 120, 190, 23)
      ctx.fill()
      ctx.strokeStyle = paint.light
      ctx.lineWidth = 3
      ctx.stroke()
      ctx.fillStyle = '#fffdf2'
      ctx.beginPath()
      ctx.moveTo(64, 17)
      ctx.lineTo(100, 54)
      ctx.lineTo(78, 54)
      ctx.lineTo(78, 92)
      ctx.lineTo(50, 92)
      ctx.lineTo(50, 54)
      ctx.lineTo(28, 54)
      ctx.fill()
      ctx.font = '900 63px system-ui'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(remaining), 65, 131)
      ctx.font = '900 30px system-ui'
      ctx.fillText(paint.icon, 65, 171)
    })
    roofTextures.set(key, result)
  }
  return result
}

const wheelGeometry = new T.CylinderGeometry(.184, .184, .118, 20).rotateZ(Math.PI / 2)
const hubGeometry = new T.CylinderGeometry(.105, .107, .034, 20).rotateZ(Math.PI / 2)
const coachGeometries = new Map<string, T.BufferGeometry[]>()
const coat = new T.MeshPhysicalMaterial({
  vertexColors: true, roughness: .27, metalness: .17, clearcoat: 1, clearcoatRoughness: .16, envMapIntensity: .95,
})
const glazing = new T.MeshPhysicalMaterial({
  vertexColors: true, roughness: .17, metalness: .16, clearcoat: .92, clearcoatRoughness: .12, envMapIntensity: 1.05,
})
const trim = new T.MeshStandardMaterial({ vertexColors: true, roughness: .49, metalness: .23, envMapIntensity: .63 })
const coachSurfaces = [coat, glazing, trim]

function paintVertices(geometry: T.BufferGeometry, color: T.Color) {
  const values = new Float32Array(geometry.attributes.position.count * 3)
  for (let index = 0; index < values.length; index += 3) color.toArray(values, index)
  geometry.setAttribute('color', new T.BufferAttribute(values, 3))
}

export function batchMesh(parts: T.Mesh[], surface: T.MeshStandardMaterial) {
  const geometries = parts.map(part => {
    part.updateMatrix()
    const geometry = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()).applyMatrix4(part.matrix)
    paintVertices(geometry, (part.material as T.MeshStandardMaterial).color)
    return geometry
  })
  const merged = mergeGeometries(geometries)
  geometries.forEach(geometry => geometry.dispose())
  return new T.Mesh(merged, surface)
}

function buildCoach(vehicle: Vehicle, length: number) {
  const paint = palette[vehicle.color]
  const nose = -length / 2
  const tail = length / 2
  const roofTint = '#' + new T.Color(paint.body).lerp(new T.Color(paint.light), .37).getHexString()
  const shell = [
    box(.86, .51, length, paint.body, 0, .435, 0, .15),
    box(.81, .18, length * .94, paint.dark, 0, .256, 0, .08),
    box(.75, .14, length * .83, paint.body, 0, .795, .035, .064),
    box(.64, .052, length * .71, roofTint, 0, .865, .042, .025),
  ]
  const windows = [
    box(.813, .287, length - .16, '#214158', 0, .646, .003, .121),
    box(.65, .176, .065, '#426e86', 0, .645, nose + .066, .025),
    box(.61, .028, .021, '#8caebe', 0, .700, nose + .029, .011),
    box(.58, .124, .047, '#395469', 0, .647, tail - .062, .023),
  ]
  const detail = [
    box(.72, .087, .110, '#253342', 0, .275, nose + .019, .036),
    box(.69, .070, .092, '#aebac0', 0, .237, tail - .021, .029),
    box(.31, .076, .041, '#213442', 0, .391, nose + .01, .012),
    box(.26, .015, .015, '#b4c9d1', 0, .405, nose - .013, .006),
  ]
  const axles = vehicle.length > 2 ? [nose + .345, tail - .34, tail - .73] : [nose + .32, tail - .30]
  for (const side of [-1, 1]) {
    for (const z of axles) {
      const wheel = new T.Mesh(wheelGeometry, material('#141d2b'))
      wheel.position.set(side * .396, .184, z)
      const hub = new T.Mesh(hubGeometry, material('#afc0c7'))
      hub.position.set(side * .456, .184, z)
      detail.push(wheel, hub, box(.032, .061, .061, '#526374', side * .477, .184, z, .023))
    }
    const pillars = vehicle.length > 2 ? 4 : 3
    for (let index = 1; index <= pillars; index++) {
      shell.push(box(.036, .253, .040, paint.body, side * .409, .649, index / (pillars + 1) * length + nose, .009))
    }
    detail.push(
      box(.143, .091, .059, '#fdf0bf', side * .292, .389, nose + .012, .025),
      box(.115, .073, .041, '#fd7664', side * .296, .408, tail + .002, .023),
      box(.028, .046, length * .71, paint.light, side * .428, .437, .061, .013),
      box(.034, .030, .154, '#152d40', side * .438, .521, nose + .47, .013),
      box(.074, .054, .116, '#334b5b', side * .452, .603, nose + .18, .026),
    )
  }
  return [shell, windows, detail].map((pieces, index) => batchMesh(pieces, coachSurfaces[index]).geometry)
}

export function makeBus(vehicle: Vehicle, scenery = false) {
  const length = vehicle.length === 3 ? 2.77 : vehicle.seats === 6 ? 2.02 : 1.72
  const key = `${vehicle.color}/${vehicle.seats}`
  let geometries = coachGeometries.get(key)
  if (!geometries) {
    geometries = buildCoach(vehicle, length)
    coachGeometries.set(key, geometries)
  }
  const bus = new T.Group()
  geometries.forEach((geometry, index) => {
    const mesh = new T.Mesh(geometry, coachSurfaces[index])
    mesh.castShadow = index === 0 && !scenery
    bus.add(mesh)
  })
  const decal = new T.Mesh(roofPlane, new T.MeshBasicMaterial({ map: roofTexture(vehicle.color, vehicle.seats), transparent: true, depthWrite: false }))
  decal.rotation.x = -Math.PI / 2
  decal.position.set(0, .897, .043)
  if (!scenery) bus.add(decal)

  return {
    appearance: bus,
    length,
    setRemaining(remaining: number) {
      decal.material.map = roofTexture(vehicle.color, remaining)
    },
    dispose() { decal.material.dispose() },
  }
}

export type BusModel = ReturnType<typeof makeBus>

const people = new Map<Color, T.BufferGeometry>()
const personMaterial = new T.MeshPhysicalMaterial({
  vertexColors: true, roughness: .42, clearcoat: .32, clearcoatRoughness: .32, envMapIntensity: .7,
})
const walkClock = { value: 0 }
const walkStrength = { value: 0 }

export function setWalkCycle(time: number, active: boolean) {
  walkClock.value = time
  walkStrength.value = active ? 1 : 0
}

personMaterial.onBeforeCompile = shader => {
  shader.uniforms.walkClock = walkClock
  shader.uniforms.walkStrength = walkStrength
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float walkClock;\nuniform float walkStrength;\nattribute float stride;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      float gait = sin(walkClock * 10.0 + modelMatrix[3].x * 1.9 + modelMatrix[3].z * 0.8);
      transformed.z += gait * stride * 0.096 * walkStrength;
      transformed.y += max(0.0, gait * stride) * 0.044 * walkStrength;
    `)
}

function personGeometry(color: Color) {
  const paint = palette[color]
  const skin = color === 'pink' || color === 'blue' ? '#db9c70' : '#f6c392'
  const parts = [
    { at: [0, .520, -.014], size: [.135, .142, .126], color: skin, steps: 0 },
    { at: [0, .613, .006], size: [.141, .079, .134], color: paint.body, steps: 0 },
    { at: [0, .582, -.104], size: [.139, .027, .088], color: paint.dark, steps: 0 },
    { at: [0, .312, .008], size: [.125, .157, .103], color: paint.body, steps: 0 },
    { at: [0, .317, .094], size: [.090, .120, .055], color: paint.dark, steps: 0 },
    { at: [0, .377, .114], size: [.074, .044, .038], color: paint.light, steps: 0 },
    { at: [-.062, .127, .006], size: [.054, .112, .057], color: '#293a50', steps: -1 },
    { at: [.062, .127, .006], size: [.054, .112, .057], color: '#293a50', steps: 1 },
    { at: [-.065, .052, -.028], size: [.062, .042, .079], color: '#edf2e8', steps: -1 },
    { at: [.065, .052, -.028], size: [.062, .042, .079], color: '#edf2e8', steps: 1 },
    { at: [-.132, .322, -.003], size: [.042, .082, .049], color: paint.body, steps: .72 },
    { at: [.132, .322, -.003], size: [.042, .082, .049], color: paint.body, steps: -.72 },
    { at: [-.139, .267, -.016], size: [.039, .046, .041], color: skin, steps: .72 },
    { at: [.139, .267, -.016], size: [.039, .046, .041], color: skin, steps: -.72 },
    { at: [-.045, .522, -.126], size: [.018, .021, .016], color: '#293446', steps: 0 },
    { at: [.045, .522, -.126], size: [.018, .021, .016], color: '#293446', steps: 0 },
  ]
  const geometries = parts.map((part, index) => {
    const segments = index < 4 ? 16 : 10
    const shape = new T.SphereGeometry(1, segments, index < 4 ? 10 : 7)
      .scale(part.size[0], part.size[1], part.size[2]).translate(part.at[0], part.at[1], part.at[2])
    paintVertices(shape, new T.Color(part.color))
    const stride = new Float32Array(shape.attributes.position.count).fill(part.steps)
    shape.setAttribute('stride', new T.BufferAttribute(stride, 1))
    return shape
  })
  const geometry = mergeGeometries(geometries)
  geometries.forEach(shape => shape.dispose())
  return geometry
}

export function makePerson(color: Color) {
  let geometry = people.get(color)
  if (!geometry) {
    geometry = personGeometry(color)
    people.set(color, geometry)
  }
  return new T.Mesh(geometry, personMaterial)
}

export function groundLabel(value: string, w: number, h: number, color: string) {
  const texture = decalTexture(640, 192, ctx => {
    ctx.scale(2, 2)
    ctx.fillStyle = color
    ctx.font = '900 56px system-ui'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillText(value, 160, 49, 310)
  })
  const label = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }))
  label.rotation.x = -Math.PI / 2
  return label
}
