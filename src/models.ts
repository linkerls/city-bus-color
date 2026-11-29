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

function decalTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

const roofTextures = new Map<string, T.CanvasTexture>()
const roofPlane = new T.PlaneGeometry(.59, 1.04)

function roofTexture(color: Color, remaining: number) {
  const key = `${color}/${remaining}`
  let result = roofTextures.get(key)
  if (!result) {
    const paint = palette[color]
    result = decalTexture(128, 200, ctx => {
      ctx.fillStyle = paint.dark
      ctx.beginPath()
      ctx.roundRect(4, 5, 120, 190, 23)
      ctx.fill()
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

const wheelGeometry = new T.CylinderGeometry(.183, .183, .11, 12).rotateZ(Math.PI / 2)

const coachGeometries = new Map<string, T.BufferGeometry>()
const coachMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .045 })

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
  const bus = new T.Group()
  const body = box(.83, .49, length, paint.body, 0, .43, 0, .115)
  bus.add(body, box(.79, .14, length * .94, paint.dark, 0, .24, 0))
  bus.add(box(.76, .10, length * .79, paint.light, 0, .746, .075))
  bus.add(box(.81, .23, length - .25, '#16394e', 0, .622, -.018, .09))
  bus.add(box(.73, .103, length * .81, paint.body, 0, .755, .045))
  bus.add(box(.63, .018, length * .69, paint.light, -.015, .813, .04, .012))
  bus.add(box(.65, .13, .09, '#b9eced', 0, .623, -length / 2 + .043))
  bus.add(box(.62, .073, .085, '#1a3149', 0, .284, -length / 2 - .016))
  bus.add(box(.56, .055, .081, '#b5a1ad', 0, .251, length / 2 + .006))
  const axles = length > 2 ? [-length / 2 + .31, length / 2 - .34, length / 2 - .71] : [-length / 2 + .3, length / 2 - .29]
  for (const side of [-1, 1]) {
    for (const axle of axles) {
      const wheel = new T.Mesh(wheelGeometry, material('#152235'))
      wheel.position.set(side * .394, .189, axle)
      bus.add(wheel)
      const hub = box(.03, .13, .13, '#91a6b4', side * .458, .188, axle, .025)
      bus.add(hub)
    }
    for (let index = 0; index < (length > 2 ? 3 : 2); index++) {
      bus.add(box(.039, .235, .058, paint.body, side * .401, .615, (index + 1) / (length > 2 ? 4 : 3) * length - length / 2))
    }
    bus.add(box(.13, .074, .059, '#fff1a6', side * .273, .376, -length / 2 - .026))
    bus.add(box(.114, .065, .049, '#ff6e5c', side * .275, .412, length / 2 + .004))
    bus.add(box(.022, .045, length * .65, paint.light, side * .414, .463, .017))
  }
  return batchMesh(bus.children as T.Mesh[], coachMaterial).geometry
}

export function makeBus(vehicle: Vehicle, scenery = false) {
  const length = vehicle.length === 3 ? 2.77 : vehicle.seats === 6 ? 2.02 : 1.72
  const key = `${vehicle.color}/${vehicle.seats}`
  let geometry = coachGeometries.get(key)
  if (!geometry) {
    geometry = buildCoach(vehicle, length)
    coachGeometries.set(key, geometry)
  }
  const bus = new T.Group()
  const body = new T.Mesh(geometry, coachMaterial)
  body.castShadow = !scenery
  bus.add(body)
  const decal = new T.Mesh(roofPlane, new T.MeshBasicMaterial({ map: roofTexture(vehicle.color, vehicle.seats), transparent: true, depthWrite: false }))
  decal.rotation.x = -Math.PI / 2
  decal.position.set(0, .828, .021)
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
const personMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: .47 })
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
  const parts = [
    { position: [0, .425, 0], scale: [.155, .161, .145], color: paint.body },
    { position: [0, .26, 0], scale: [.16, .166, .115], color: paint.body },
    { position: [-.081, .093, 0], scale: [.062, .098, .073], color: paint.dark },
    { position: [.081, .093, 0], scale: [.062, .098, .073], color: paint.dark },
    { position: [-.052, .434, -.124], scale: [.019, .024, .017], color: paint.dark },
    { position: [.052, .434, -.124], scale: [.019, .024, .017], color: paint.dark },
  ]
  const geometries = parts.map((part, index) => {
    const shape = new T.SphereGeometry(1, 9, 7).scale(part.scale[0], part.scale[1], part.scale[2])
      .translate(part.position[0], part.position[1], part.position[2])
    paintVertices(shape, new T.Color(part.color))
    const stride = new Float32Array(shape.attributes.position.count).fill(index === 2 ? -1 : index === 3 ? 1 : 0)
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
  const texture = decalTexture(320, 96, ctx => {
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
