import * as T from 'three'
import { box, groundLabel, makeBus, makePerson, material, palette, type BusModel } from './models'
import { directions, type Color, type Level, type State, type Vehicle } from './rules'

const step = 1.13
const edge = 5.03
const startZ = .96
const berthZ = -1.65
const aisleZ = .14
const yaw: Record<Vehicle['facing'], number> = { N: 0, E: -Math.PI / 2, S: Math.PI, W: Math.PI / 2 }
const queueTrack = new T.CatmullRomCurve3([
  [0, -3.52], [2.45, -3.58], [3.65, -4.32], [4.04, -5.65], [3.61, -6.89],
  [2.42, -7.38], [.25, -7.38], [-2.54, -7.38], [-3.91, -6.68], [-4.02, -5.35],
  [-3.25, -4.43], [-1.58, -4.35],
].map(([x, z]) => new T.Vector3(x, .01, z)))
const queueLength = queueTrack.getLength()
const shown = Math.floor(queueLength / .35) + 1

function yardPoint(vehicle: Vehicle) {
  const [dx, dz] = directions[vehicle.facing]
  return new T.Vector3((vehicle.col - 3.5 - dx * (vehicle.length - 1) / 2) * step, 0,
    startZ + (vehicle.row - dz * (vehicle.length - 1) / 2) * step)
}

const dockX = (slot: number, total: number) => (slot - (total - 1) / 2) * 1.63
const eased = (t: number) => t * t * (3 - 2 * t)
const fast = (t: number) => 1 - (1 - t) ** 2
const mix = (a: number, b: number, t: number) => a + (b - a) * t

function tween(duration: number, update: (t: number) => void) {
  if (!duration) {
    update(1)
    return Promise.resolve()
  }
  return new Promise<void>(resolve => {
    const start = performance.now()
    function frame(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      update(t)
      if (t < 1) requestAnimationFrame(frame)
      else resolve()
    }
    requestAnimationFrame(frame)
  })
}

function trackPosition(index: number) {
  return queueTrack.getPointAt(Math.min(1, Math.max(0, index * .35 / queueLength)))
}

function roadDash(x: number, z: number, w: number, d: number, color = '#8fa8b1') {
  return box(w, .01, d, color, x, .013, z, .008)
}

function makeTrack() {
  const vertices: number[] = []
  const triangles: number[] = []
  for (let i = 0; i <= 116; i++) {
    const t = i / 116
    const p = queueTrack.getPointAt(t)
    const v = queueTrack.getTangentAt(t)
    for (const side of [-1, 1]) vertices.push(p.x + v.z * .40 * side, .027, p.z - v.x * .40 * side)
    if (i < 116) triangles.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, new T.MeshStandardMaterial({ color: '#fbefc9', side: T.DoubleSide }))
}

function island(scene: T.Scene, x: number, z: number, seed: number) {
  scene.add(box(.80, .12, .80, '#d9f0cf', x, .025, z, .16))
  const trunk = new T.Mesh(new T.CylinderGeometry(.065, .105, .55, 8), material('#96674e'))
  trunk.position.set(x, .38, z)
  scene.add(trunk)
  for (let i = 0; i < 5; i++) {
    const angle = seed + i * Math.PI * .4
    const leaf = new T.Mesh(new T.SphereGeometry(1, 9, 6), material(i % 2 ? '#518c68' : '#77b57c'))
    leaf.scale.set(.36, .115, .16)
    leaf.position.set(x + Math.cos(angle) * .21, .68 - i * .015, z + Math.sin(angle) * .21)
    leaf.rotation.y = -angle
    leaf.castShadow = true
    scene.add(leaf)
  }
}

function makeTown(scene: T.Scene) {
  scene.background = new T.Color('#96cfbb')
  const slab = box(12.3, .27, 17.98, '#a8d7be', 0, -.22, .02, .20)
  slab.receiveShadow = true
  const garage = box(9.77, .14, 8.46, '#2f4659', 0, -.068, 4.39, .18)
  garage.receiveShadow = true
  const street = box(12.2, .14, 3.85, '#385164', 0, -.069, -1.72, .18)
  street.receiveShadow = true
  const plaza = box(9.54, .15, 4.87, '#dce8cb', 0, -.073, -5.63, .20)
  plaza.receiveShadow = true
  scene.add(slab, garage, street, plaza, makeTrack())
  for (const x of [-5.08, 5.08]) {
    const road = box(.67, .12, 8.66, '#385164', x, -.067, 4.4)
    road.receiveShadow = true
    scene.add(road)
    for (let z = .7; z < 8.7; z += .67) scene.add(roadDash(x, z, .04, .31, '#bcc7ba'))
  }
  for (let x = -4.65; x <= 4.7; x += .39) {
    scene.add(roadDash(x, .27, .22, .035))
    scene.add(roadDash(x, 8.42, .23, .045))
  }
  for (let col = 0; col < 8; col++) {
    for (let row = 0; row < 7; row++) {
      scene.add(roadDash((col - 3.5) * step, startZ + row * step, .043, .043, '#638496'))
    }
  }

  const kiosk = new T.Group()
  kiosk.position.set(.0, 0, -5.72)
  const base = box(3.10, .24, 1.49, '#e6caa2', 0, .115, 0, .16)
  const glass = box(2.86, .65, 1.25, '#34677a', 0, .53, 0, .16)
  const roof = box(3.16, .20, 1.54, '#126b68', 0, .939, 0, .12)
  roof.castShadow = true
  kiosk.add(base, glass, roof, box(2.99, .06, 1.42, '#3e9f91', 0, 1.055, 0, .06))
  for (let i = -3; i <= 3; i++) kiosk.add(box(.043, .46, .045, '#d8dfcc', i * .40, .54, .632))
  for (const x of [-1.10, 1.10]) kiosk.add(box(.12, .38, .105, '#fed88f', x, .49, .665))
  const sign = groundLabel('BAY TERMINAL', 2.71, .64, '#ffedbd')
  sign.position.set(0, 1.09, .09)
  kiosk.add(sign)
  scene.add(kiosk)
  for (const [x, z, seed] of [[-4.99, -7.35, 0], [4.91, -7.10, 2], [-4.76, -4.28, 1], [4.88, -4.09, 3], [-3.21, -5.65, 3], [3, -5.44, 1]]) island(scene, x, z, seed)
  for (const x of [-.9, -.6, -.3, 0, .3, .6, .9]) scene.add(roadDash(x, -3.17, .145, .36, '#fff0b3'))
  const gate = groundLabel('PICKUP', 1.8, .35, '#f7e8bd')
  gate.position.set(0, .019, -2.84)
  scene.add(gate)
  for (const x of [-1.25, 1.25]) {
    scene.add(box(.13, .40, .13, '#efb85c', x, .21, -3.17))
  }
}

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-6, 6, 8, -8, .1, 90)
  camera.position.set(0, 19, 12.0)
  camera.lookAt(0, 0, .24)
  const daylight = new T.DirectionalLight('#fff2dd', 2.65)
  daylight.position.set(-7, 13, -6)
  daylight.castShadow = true
  daylight.shadow.mapSize.set(1024, 1024)
  Object.assign(daylight.shadow.camera, { left: -11, right: 11, top: 12, bottom: -12, near: .2, far: 32 })
  daylight.shadow.normalBias = .027
  daylight.shadow.blurSamples = 6
  daylight.shadow.radius = 2.4
  scene.add(daylight, new T.HemisphereLight('#edfaff', '#6f798c', 2.15))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.10
  makeTown(scene)
  const parking = new T.Group()
  const crowd = new T.Group()
  const fleet = new T.Group()
  const fx = new T.Group()
  scene.add(parking, crowd, fleet, fx)
  const buses = new Map<string, BusModel>()
  const riders: T.Mesh[] = []
  const slotLabels: ReturnType<typeof groundLabel>[] = []
  let currentLevel: Level
  let currentQueue: Color[] = []
  let cursor = 0

  function paint() {
    renderer.render(scene, camera)
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    const aspect = w / h
    const half = Math.max(8.18, 5.62 / aspect)
    camera.top = half
    camera.bottom = -half
    camera.left = -half * aspect
    camera.right = half * aspect
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6))
    renderer.setSize(w, h, false)
    paint()
  }

  function fillCrowd(count: number) {
    for (let index = 0; index < Math.min(shown, count); index++) {
      if (riders[index]) continue
      const color = currentQueue[cursor + index]
      if (!color) break
      const person = makePerson(color)
      person.position.copy(trackPosition(index))
      person.rotation.y = Math.PI + index % 3 * .15
      crowd.add(person)
      riders[index] = person
    }
  }

  function sync(level: Level, state: State) {
    if (level !== currentLevel) {
      currentLevel = level
      for (const bus of buses.values()) bus.dispose()
      fleet.clear()
      buses.clear()
      for (const vehicle of level.vehicles) {
        const model = makeBus(vehicle)
        buses.set(vehicle.id, model)
        fleet.add(model.appearance)
      }
      parking.clear()
      for (const label of slotLabels.splice(0)) {
        label.geometry.dispose()
        label.material.map?.dispose()
        label.material.dispose()
      }
      for (let index = 0; index < level.berths; index++) {
        const x = dockX(index, level.berths)
        const pad = box(1.22, .045, 2.42, '#314452', x, .005, berthZ, .12)
        pad.receiveShadow = true
        parking.add(pad)
        for (const side of [-1, 1]) {
          for (let i = 0; i < 5; i++) parking.add(roadDash(x + side * .61, berthZ - .88 + i * .44, .045, .23, '#a9d7c1'))
        }
        const mark = groundLabel(String(index + 1).padStart(2, '0'), .66, .32, '#bddac8')
        mark.position.set(x, .031, berthZ + .78)
        parking.add(mark)
        slotLabels.push(mark)
      }
    }
    for (const vehicle of level.vehicles) {
      const model = buses.get(vehicle.id)!
      const bus = model.appearance
      bus.scale.setScalar(1)
      bus.rotation.set(0, yaw[vehicle.facing], 0)
      if (state.yard.includes(vehicle.id)) {
        bus.visible = true
        bus.position.copy(yardPoint(vehicle))
        model.setRemaining(vehicle.seats)
        continue
      }
      const slot = state.berths.findIndex(entry => entry?.id === vehicle.id)
      bus.visible = slot !== -1
      if (slot !== -1) {
        bus.position.set(dockX(slot, level.berths), 0, berthZ)
        bus.rotation.y = 0
        model.setRemaining(state.berths[slot]!.remaining)
      }
    }
    crowd.clear()
    fx.clear()
    riders.length = 0
    currentQueue = level.queue
    cursor = state.cursor
    fillCrowd(currentQueue.length - cursor)
    paint()
  }

  function screenPoint(position: T.Vector3) {
    const { x, y } = position.clone().project(camera)
    return { x: (x + 1) * 50, y: (1 - y) * 50 }
  }

  function hitRect(vehicle: Vehicle) {
    const center = yardPoint(vehicle).setY(.40)
    const [dx, dz] = directions[vehicle.facing]
    const long = buses.get(vehicle.id)!.length / 2 + .09
    const corners = [-1, 1].flatMap(a => [-1, 1].map(b => screenPoint(new T.Vector3(
      center.x + a * (dx ? long : .46), center.y, center.z + b * (dz ? long : .47)))))
    const left = Math.min(...corners.map(point => point.x))
    const top = Math.min(...corners.map(point => point.y))
    const width = Math.max(...corners.map(point => point.x)) - left
    const height = Math.max(...corners.map(point => point.y)) - top
    const paddedWidth = Math.max(width, 2400 / canvas.clientWidth)
    const paddedHeight = Math.max(height, 2400 / canvas.clientHeight)
    return {
      left: left - (paddedWidth - width) / 2,
      top: top - (paddedHeight - height) / 2,
      width: paddedWidth,
      height: paddedHeight,
    }
  }

  const dustGeometry = new T.SphereGeometry(.12, 7, 5)
  function dustTrail(color: string, count: number) {
    const dots = Array.from({ length: count }, () => {
      const dot = new T.Mesh(dustGeometry, material(color))
      dot.visible = false
      fx.add(dot)
      return dot
    })
    return {
      draw(t: number, sample: (time: number) => T.Vector3) {
        dots.forEach((dot, index) => {
          const offset = (index + 1) * .025
          dot.visible = t > offset && t < .98
          if (!dot.visible) return
          dot.position.copy(sample(t - offset))
          dot.position.x += Math.sin(index * 2.34) * offset * 1.8
          dot.position.y = .13 + offset * .68
          dot.scale.setScalar(.88 + offset * 3)
        })
      },
      remove() { fx.remove(...dots) },
    }
  }

  function follow(bus: T.Group, curve: T.CatmullRomCurve3, t: number) {
    const distance = Math.min(.9999, t)
    bus.position.copy(curve.getPointAt(distance))
    const heading = curve.getTangentAt(distance)
    bus.rotation.y = Math.atan2(-heading.x, -heading.z)
  }

  async function enter(vehicle: Vehicle, slot: number, reduced: boolean) {
    const bus = buses.get(vehicle.id)!.appearance
    const target = new T.Vector3(dockX(slot, currentLevel.berths), 0, berthZ)
    if (reduced) {
      bus.position.copy(target)
      bus.rotation.y = 0
      return
    }
    const from = yardPoint(vehicle)
    const [dx, dz] = directions[vehicle.facing]
    const exit = from.clone()
    if (dx) exit.x = dx * edge
    else exit.z = dz > 0 ? 8.87 : aisleZ
    const side = dx ? dx : from.x < 0 ? -1 : 1
    const via = exit.clone()
    if (!dx) via.x = side * edge
    const street = new T.Vector3(side * edge, 0, aisleZ)
    const curve = new T.CatmullRomCurve3(
      [exit, ...(dz > 0 ? [via] : []), ...(dx || dz > 0 ? [street] : []),
        new T.Vector3(target.x, 0, aisleZ), target],
      false, 'centripetal',
    )
    const dust = dustTrail('#e2ffe5', 9)
    await tween(365, time => {
      const t = time < .52 ? (time / .52) ** 1.5 : (time - .52) / .48
      if (time < .52) {
        bus.position.lerpVectors(from, exit, t)
        bus.rotation.y = yaw[vehicle.facing]
      } else {
        follow(bus, curve, fast(t))
        const difference = bus.rotation.y - yaw[vehicle.facing]
        const shortest = Math.atan2(Math.sin(difference), Math.cos(difference))
        bus.rotation.y = yaw[vehicle.facing] + shortest * eased(Math.min(1, t * 5))
      }
      bus.scale.setScalar(1 + Math.sin(Math.PI * time) * .095)
      dust.draw(time, cue => cue < .52 ? from.clone().lerp(exit, (cue / .52) ** 1.5) : curve.getPointAt(fast((cue - .52) / .48)))
      paint()
    })
    bus.position.copy(target)
    bus.rotation.y = 0
    bus.scale.setScalar(1)
    dust.remove()
    paint()
  }

  async function board(id: string, count: number, prior: number, reduced: boolean, onBoard: () => void) {
    const model = buses.get(id)!
    const target = model.appearance.position.clone().add(new T.Vector3(.30, .30, -.36))
    cursor += count
    const joining = riders.splice(0, count)
    const source = joining.map(rider => rider.position.clone())
    const time = reduced ? 0 : 200 + (count - 1) * 32
    let completed = 0
    await tween(time, t => {
      const step = time * t
      for (let index = 0; index < joining.length; index++) {
        const p = reduced ? 1 : Math.min(1, Math.max(0, (step - index * 32) / 200))
        if (p >= 1) {
          if (joining[index].visible) {
            joining[index].visible = false
            completed++
            model.setRemaining(prior - completed)
            onBoard()
          }
        } else {
          joining[index].position.lerpVectors(source[index], target, eased(p))
          joining[index].position.y += Math.sin(p * Math.PI) * .46
          joining[index].rotation.y = mix(Math.PI, Math.PI * 1.28, p)
          joining[index].scale.setScalar(1 - p * .22)
        }
      }
      riders.forEach((person, index) => {
        person.position.lerpVectors(trackPosition(index + count), trackPosition(index), eased(t))
        person.position.y = Math.abs(Math.sin(t * Math.PI * 3 + index * .7)) * .035
      })
      if (!reduced) paint()
    })
    crowd.remove(...joining)
    fillCrowd(currentQueue.length - cursor)
    model.setRemaining(prior - count)
    if (!reduced) paint()
  }

  async function depart(id: string, reduced: boolean) {
    const bus = buses.get(id)!.appearance
    if (reduced) {
      bus.visible = false
      return
    }
    const from = bus.position.clone()
    const curve = new T.CatmullRomCurve3([from, new T.Vector3(from.x, 0, -.38),
      new T.Vector3(from.x + .67, 0, aisleZ), new T.Vector3(7, 0, aisleZ)])
    const pullOut = Math.min(.39, 2.05 / curve.getLength())
    const ring = new T.Mesh(new T.RingGeometry(.68, .79, 30), new T.MeshBasicMaterial({ color: '#fff1a7', transparent: true, side: T.DoubleSide, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.copy(from).setY(.08)
    fx.add(ring)
    const color = currentLevel.vehicles.find(vehicle => vehicle.id === id)!.color
    const dots = dustTrail(palette[color].light, 11)
    await tween(320, t => {
      ring.scale.setScalar(.70 + 1.75 * t)
      ring.material.opacity = (1 - t) ** 1.3
      const progress = Math.max(0, (t - .14) / .86) ** 1.44
      follow(bus, curve, progress)
      if (progress < pullOut) bus.rotation.y = -Math.PI / 2 * eased(Math.max(0, progress / pullOut * 2 - 1))
      bus.position.y = Math.sin(Math.min(t * 2.7, 1) * Math.PI) * .20
      bus.scale.setScalar(1 + Math.sin(Math.PI * t) * .095)
      dots.draw(t, p => curve.getPointAt(Math.max(0, (p - .14) / .86) ** 1.44))
      paint()
    })
    bus.visible = false
    dots.remove()
    fx.remove(ring)
    ring.geometry.dispose()
    ring.material.dispose()
    paint()
  }

  async function bump(vehicle: Vehicle, reduced: boolean) {
    const bus = buses.get(vehicle.id)!.appearance
    const from = yardPoint(vehicle)
    const [dx, dz] = directions[vehicle.facing]
    await tween(reduced ? 0 : 157, t => {
      const bob = Math.sin(Math.PI * t) * .19
      bus.position.set(from.x + dx * bob, Math.sin(Math.PI * t) * .06, from.z + dz * bob)
      paint()
    })
    bus.position.copy(from)
    paint()
  }

  return { resize, sync, hitRect, enter, board, depart, bump }
}

export type GameScene = ReturnType<typeof createScene>
