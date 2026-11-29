import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { batchMesh, box, groundLabel, makeBus, makePerson, material, palette, setTextureDetail, setWalkCycle, type BusModel } from './models'
import { directions, type Color, type Level, type State, type Vehicle } from './rules'

const step = 1.13
const edge = 5.03
const startZ = .96
const berthZ = -1.65
const aisleZ = .14
const yaw: Record<Vehicle['facing'], number> = { N: 0, E: -Math.PI / 2, S: Math.PI, W: Math.PI / 2 }
const queueTracks = [-1, 1].map(side => new T.CatmullRomCurve3([
  [.38, -3.55], [1.55, -3.78], [2.85, -4.10], [3.55, -4.93], [3.55, -5.98],
  [3.10, -6.86], [3.95, -7.61], [5.10, -7.42], [7.40, -7.10],
].map(([x, z]) => new T.Vector3(x * side, .012, z))))
const queueLengths = queueTracks.map(track => track.getLength())
const spacing = .375
const visibleRiders = (Math.floor(Math.min(...queueLengths) / spacing) + 1) * 2
type Rider = { body: T.Mesh; index: number; distance: number }

function yardPoint(vehicle: Vehicle) {
  const [dx, dz] = directions[vehicle.facing]
  return new T.Vector3((vehicle.col - 3.5 - dx * (vehicle.length - 1) / 2) * step, 0,
    startZ + (vehicle.row - dz * (vehicle.length - 1) / 2) * step)
}

const dockSpacing = (total: number) => Math.min(1.63, 9.13 / total)
const dockX = (slot: number, total: number) => (slot - (total - 1) / 2) * dockSpacing(total)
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

function queueDistance(index: number, cursor: number) {
  return Math.floor((index - cursor) / 2) * spacing
}

function placeRider(rider: Rider, distance: number) {
  rider.distance = distance
  const lane = rider.index % 2
  const path = queueTracks[lane]
  const progress = Math.min(1, distance / queueLengths[lane])
  const direction = path.getTangentAt(progress)
  path.getPointAt(progress, rider.body.position)
  if (progress === 1) rider.body.position.addScaledVector(direction, distance - queueLengths[lane])
  rider.body.rotation.y = Math.atan2(direction.x, direction.z)
}

function roadDash(x: number, z: number, w: number, d: number, color = '#8fa8b1') {
  return box(w, .01, d, color, x, .013, z, .008)
}

function makeTrack(track: T.CatmullRomCurve3) {
  const vertices: number[] = []
  const triangles: number[] = []
  for (let i = 0; i <= 116; i++) {
    const t = i / 116
    const p = track.getPointAt(t)
    const v = track.getTangentAt(t)
    for (const side of [-1, 1]) vertices.push(p.x + v.z * .40 * side, .027, p.z - v.x * .40 * side)
    if (i < 116) triangles.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, new T.MeshStandardMaterial({ color: '#f3dba9', side: T.DoubleSide }))
}

function island(scene: T.Group, x: number, z: number, seed: number) {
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

function asphaltGrain() {
  const size = 96
  const data = new Uint8Array(size * size * 4)
  let seed = 5902
  for (let index = 0; index < data.length; index += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const value = 151 + (seed >>> 24) % 64
    data[index] = data[index + 1] = data[index + 2] = value
    data[index + 3] = 255
  }
  const texture = new T.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(8, 8)
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function makeContactShadows() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const ink = ctx.createRadialGradient(32, 32, 3, 32, 32, 31)
  ink.addColorStop(0, '#182f389c')
  ink.addColorStop(.53, '#182f385a')
  ink.addColorStop(1, '#182f3800')
  ctx.fillStyle = ink
  ctx.fillRect(0, 0, 64, 64)
  const shadow = new T.InstancedMesh(
    new T.PlaneGeometry(.465, .35).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false }),
    visibleRiders,
  )
  shadow.count = 0
  shadow.frustumCulled = false
  shadow.instanceMatrix.setUsage(T.DynamicDrawUsage)
  return shadow
}

function makeTown(scene: T.Group) {
  const slab = box(12.3, .27, 17.98, '#80ad99', 0, -.22, .02, .20)
  slab.receiveShadow = true
  const garage = box(9.77, .14, 8.46, '#344b56', 0, -.068, 4.39, .18)
  garage.receiveShadow = true
  garage.material = garage.material.clone()
  garage.material.bumpMap = asphaltGrain()
  garage.material.bumpScale = .043
  garage.material.roughness = .79
  const street = box(12.2, .14, 3.85, '#496471', 0, -.069, -1.72, .18)
  street.receiveShadow = true
  const plaza = box(9.54, .15, 4.87, '#d0dac2', 0, -.073, -5.63, .20)
  plaza.receiveShadow = true
  scene.add(slab, garage, street, plaza, ...queueTracks.map(makeTrack))
  const marks: T.Mesh[] = []
  for (const x of [-5.42, 5.42]) {
    const road = box(1.34, .12, 8.66, '#354f5c', x, -.067, 4.4)
    road.receiveShadow = true
    scene.add(road)
    for (let z = .7; z < 8.7; z += .67) marks.push(roadDash(x, z, .04, .31, '#bcc7ba'))
  }
  for (let x = -4.65; x <= 4.7; x += .39) {
    marks.push(roadDash(x, .27, .22, .035))
    marks.push(roadDash(x, 8.42, .23, .045))
  }
  for (let col = 0; col < 8; col++) {
    for (let row = 0; row < 7; row++) {
      marks.push(roadDash((col - 3.5) * step, startZ + row * step, .043, .043, '#638496'))
    }
  }

  const kiosk = new T.Group()
  kiosk.position.set(.0, 0, -5.72)
  const base = box(3.10, .24, 1.49, '#e6caa2', 0, .115, 0, .16)
  const glass = box(2.86, .65, 1.25, '#34677a', 0, .53, 0, .16)
  const roof = box(3.24, .24, 1.62, '#16665e', 0, .939, 0, .145)
  roof.castShadow = true
  kiosk.add(base, glass, roof, box(3.0, .072, 1.43, '#4d9d8e', 0, 1.078, 0, .06))
  kiosk.add(box(3.2, .039, .046, '#e5daba', 0, .897, .793, .014))
  for (const x of [-1.31, 1.31]) {
    kiosk.add(box(.20, .075, .97, '#9ec0bd', x, 1.128, -.082, .025))
    kiosk.add(box(.16, .092, .097, '#fff0bb', x, .796, .74, .029))
  }
  for (let i = -3; i <= 3; i++) kiosk.add(box(.043, .46, .045, '#d8dfcc', i * .40, .54, .632))
  for (const x of [-1.10, 1.10]) kiosk.add(box(.12, .38, .105, '#fed88f', x, .49, .665))
  const sign = groundLabel('海湾接驳站', 2.66, .72, '#ffedbd')
  sign.position.set(0, 1.125, .09)
  kiosk.add(sign)
  scene.add(kiosk)
  for (const x of [-4.84, 4.84]) {
    scene.add(box(.09, .12, 7.88, '#aabfab', x, .027, 4.43, .032))
  }
  for (const [x, z, seed] of [[-4.87, -6.51, 0], [4.87, -6.51, 2], [-4.67, -4.25, 1], [4.66, -4.25, 3], [-2.25, -5.62, 3], [2.23, -5.62, 1]]) island(scene, x, z, seed)
  for (const x of [-.9, -.6, -.3, 0, .3, .6, .9]) marks.push(roadDash(x, -3.17, .145, .36, '#fff0b3'))
  const gate = groundLabel('PICKUP', 1.8, .35, '#f7e8bd')
  gate.position.set(0, .019, -2.84)
  scene.add(gate)
  for (const x of [-1.25, 1.25]) {
    scene.add(box(.13, .40, .13, '#efb85c', x, .21, -3.17))
  }
  scene.add(batchMesh(marks, new T.MeshStandardMaterial({ vertexColors: true, roughness: .84 })))
}

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true })
  const scene = new T.Scene()
  scene.background = new T.Color('#29484b')
  const world = new T.Group()
  scene.add(world)
  setTextureDetail(renderer.capabilities.getMaxAnisotropy())
  const room = new RoomEnvironment()
  const reflect = new T.PMREMGenerator(renderer)
  scene.environment = reflect.fromScene(room, .06).texture
  scene.environmentIntensity = .47
  room.dispose()
  reflect.dispose()
  const camera = new T.OrthographicCamera(-6, 6, 8, -8, .1, 90)

  const daylight = new T.DirectionalLight('#fff1de', 2.66)
  daylight.position.set(-6.5, 14, -5.3)
  daylight.castShadow = true
  daylight.shadow.mapSize.set(2048, 2048)
  Object.assign(daylight.shadow.camera, { left: -12, right: 12, top: 13, bottom: -13, near: .2, far: 37 })
  daylight.shadow.normalBias = .022
  daylight.shadow.blurSamples = 6
  daylight.shadow.radius = 3
  const fill = new T.DirectionalLight('#d7eeff', .62)
  fill.position.set(5.4, 8, 12)
  scene.add(daylight, fill, new T.HemisphereLight('#e6f4ee', '#6d7771', .78))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = .94
  makeTown(world)
  const parking = new T.Group()
  const crowd = new T.Group()
  const fleet = new T.Group()
  const fx = new T.Group()
  const waitingMarker = new T.Mesh(
    new T.RingGeometry(.17, .25, 24),
    new T.MeshBasicMaterial({ color: '#1c8969', side: T.DoubleSide }),
  )
  waitingMarker.rotation.x = -Math.PI / 2
  waitingMarker.visible = false
  const personShadows = makeContactShadows()
  const shadowMatrix = new T.Matrix4()
  world.add(parking, crowd, fleet, fx, waitingMarker, personShadows)
  const buses = new Map<string, BusModel>()
  const riders: Rider[] = []
  const slotLabels: ReturnType<typeof groundLabel>[] = []
  const parkingSurface = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75 })
  const padGroups = new T.Group()
  parking.add(padGroups)
  const traffic = (['yellow', 'blue'] as const).map((color, index) => {
    const model = makeBus({ id: '', color, seats: 4, length: 2, facing: index ? 'S' : 'N', col: 0, row: 0 }, true)
    const van = model.appearance
    van.scale.setScalar(.64)
    van.rotation.y = index ? Math.PI : 0
    world.add(van)
    return van
  })

  let currentLevel: Level
  let slotLayout = ''
  let totalSlots = 0
  let cursor = -1
  let reducedMotion = false
  let animationCount = 0
  let ambientFrame = 0
  let ambientPaused = false
  let lastPaint = performance.now()
  let lastShadow = -Infinity
  let clock = 0

  function paint(shadows = true) {
    const now = performance.now()
    const dt = reducedMotion || document.hidden ? 0 : Math.min(.075, (now - lastPaint) / 1000)
    lastPaint = now
    clock += dt
    setWalkCycle(clock, !reducedMotion)
    traffic.forEach((van, index) => {
      const travel = (clock * 2.25 + index * 8.6 + 3.3) % 16.6
      van.position.set(index ? 5.69 : -5.69, 0, index ? travel - 4.7 : 11.9 - travel)
      van.visible = !reducedMotion && van.position.z > -.8 && van.position.z < 9.45
    })

    if (!animationCount) {
      for (const rider of riders) {
        const end = queueDistance(rider.index, cursor)
        if (rider.distance > end) placeRider(rider, reducedMotion ? end : Math.max(end, rider.distance - dt * 2.35))
        const stride = Math.sin(clock * 10 + rider.index * 1.23)
        rider.body.position.y = .012 + (reducedMotion ? 0 : Math.abs(stride) * .047)
        rider.body.rotation.z = reducedMotion ? 0 : stride * .12
      }
      let i = 0
      for (const { appearance } of buses.values()) {
        appearance.scale.y = reducedMotion ? 1 : 1 + .035 * Math.sin(clock * 6.5 + i++ * .93)
      }
    }
    personShadows.count = riders.length
    riders.forEach(({ body }, index) => {
      personShadows.setMatrixAt(index, shadowMatrix.makeTranslation(body.position.x, .032, body.position.z))
    })
    personShadows.instanceMatrix.needsUpdate = true
    const next = riders[0]?.body
    waitingMarker.visible = !!next
    if (next) waitingMarker.position.copy(next.position).setY(.045)
    if (shadows && (!animationCount || now - lastShadow >= 68)) {
      renderer.shadowMap.needsUpdate = true
      lastShadow = now
    }
    renderer.render(scene, camera)
  }

  function ambient(now: number) {
    ambientFrame = 0
    if (reducedMotion || ambientPaused || document.hidden) return
    if (!animationCount && now - lastPaint >= 42) paint(false)
    ambientFrame = requestAnimationFrame(ambient)
  }

  function refreshAmbient() {
    if (ambientFrame) cancelAnimationFrame(ambientFrame)
    ambientFrame = 0
    if (!reducedMotion && !ambientPaused && !document.hidden) {
      lastPaint = performance.now()
      ambientFrame = requestAnimationFrame(ambient)
    }
  }

  function setReducedMotion(value: boolean) {
    reducedMotion = value
    refreshAmbient()
    paint()
  }

  function setAmbientPaused(value: boolean) {
    ambientPaused = value
    refreshAmbient()
  }

  document.addEventListener('visibilitychange', refreshAmbient)

  async function animate(duration: number, update: (t: number) => void) {
    animationCount++
    try {
      await tween(duration, update)
    } finally {
      animationCount--
    }
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    const aspect = w / h
    const depth = T.MathUtils.clamp(.72 / aspect, 1, 1.57)
    world.scale.z = depth
    world.updateMatrixWorld(true)
    const half = Math.max(7.65 * depth, 5.80 / aspect)
    camera.position.set(0, 17.8, 12.8 + .24 * depth)
    camera.lookAt(0, 0, .24 * depth)
    camera.updateMatrixWorld()
    camera.top = half
    camera.bottom = -half
    camera.left = -half * aspect
    camera.right = half * aspect
    camera.updateProjectionMatrix()
    const pixelBudget = 3_000_000
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 3, Math.sqrt(pixelBudget / (w * h))))
    renderer.setSize(w, h, false)
    paint()
  }

  function fillCrowd(previousCursor: number, arriving = false) {
    const limit = Math.min(currentLevel.queue.length, cursor + visibleRiders)
    const start = (riders.at(-1)?.index ?? cursor - 1) + 1
    for (let index = start; index < limit; index++) {
      const body = makePerson(currentLevel.queue[index])
      const rider = { body, index, distance: 0 }
      const approach = arriving && !reducedMotion ? .86 + .02 * (index - cursor) : 0
      placeRider(rider, queueDistance(index, previousCursor) + approach)
      crowd.add(body)
      riders.push(rider)
    }
  }

  function syncBerths(state: State) {
    const layout = state.berths.map(slot => slot === 'locked' ? '1' : '0').join('')
    if (layout === slotLayout) return
    slotLayout = layout
    totalSlots = state.berths.length
    for (const child of padGroups.children) (child as T.Mesh).geometry.dispose()
    padGroups.clear()
    for (const label of slotLabels.splice(0)) {
      parking.remove(label)
      label.geometry.dispose()
      label.material.map?.dispose()
      label.material.dispose()
    }
    const width = Math.min(1.22, dockSpacing(totalSlots) - .12)
    const pieces: T.Mesh[] = []
    state.berths.forEach((slot, index) => {
      const locked = slot === 'locked'
      const x = dockX(index, totalSlots)
      pieces.push(box(width, .045, 2.42, locked ? '#75623e' : '#273b4b', x, .005, berthZ, .10))
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) pieces.push(roadDash(x + side * width / 2, berthZ - .88 + i * .44, .045, .23, locked ? '#ffce78' : '#abdacb'))
      }
      if (locked) {
        for (let i = -3; i <= 3; i++) {
          const stripe = roadDash(x, berthZ + i * .29, width * .76, .046, '#a7854a')
          stripe.rotation.y = -.36
          pieces.push(stripe)
        }
      } else {
        const mark = groundLabel(String(index + 1).padStart(2, '0'), .66, .32, '#b6e2d1')
        mark.position.set(x, .033, berthZ + .78)
        parking.add(mark)
        slotLabels.push(mark)
      }
    })
    const pads = batchMesh(pieces, parkingSurface)
    pads.receiveShadow = true
    padGroups.add(pads)
  }

  function sync(level: Level, state: State, resetCrowd = false) {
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
      resetCrowd = true
    }
    syncBerths(state)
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
      const slot = state.berths.findIndex(entry => entry && entry !== 'locked' && entry.id === vehicle.id)
      bus.visible = slot !== -1
      const parked = state.berths[slot]
      if (parked && parked !== 'locked') {
        bus.position.set(dockX(slot, totalSlots), 0, berthZ)
        bus.rotation.y = 0
        model.setRemaining(parked.remaining)
      }
    }
    if (cursor !== state.cursor || resetCrowd) {
      crowd.clear()
      riders.length = 0
      cursor = state.cursor
      fillCrowd(cursor, resetCrowd)
    }
    paint()
  }

  function screenPoint(position: T.Vector3) {
    const { x, y } = world.localToWorld(position.clone()).project(camera)
    return { x: (x + 1) * 50, y: (1 - y) * 50 }
  }

  function berthRect(slot: number, total: number) {
    const x = dockX(slot, total)
    const half = Math.min(.61, dockSpacing(total) / 2 - .06)
    const top = screenPoint(new T.Vector3(x - half, .04, berthZ - 1.18))
    const bottom = screenPoint(new T.Vector3(x + half, .04, berthZ + 1.18))
    return { left: top.x, top: top.y, width: bottom.x - top.x, height: bottom.y - top.y }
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
    const target = new T.Vector3(dockX(slot, totalSlots), 0, berthZ)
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
    await animate(365, time => {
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
    const previousCursor = cursor
    cursor += count
    const joining = riders.splice(0, count)
    const from = joining.map(rider => rider.body.position.clone())
    fillCrowd(previousCursor)
    const startingDistances = riders.map(rider => rider.distance)
    const duration = reduced ? 0 : 235 + (count - 1) * 33
    let completed = 0
    await animate(duration, t => {
      const elapsed = duration * t
      for (const [index, rider] of joining.entries()) {
        const person = rider.body
        const progress = reduced ? 1 : Math.min(1, Math.max(0, (elapsed - index * 33) / 235))
        if (progress >= 1) {
          if (person.visible) {
            person.visible = false
            model.setRemaining(prior - ++completed)
            onBoard()
          }
        } else {
          person.position.lerpVectors(from[index], target, eased(progress))
          person.position.y += Math.sin(progress * Math.PI) * .37 + Math.abs(Math.sin(elapsed * .055 + index)) * .06
          person.rotation.y = Math.atan2(from[index].x - target.x, from[index].z - target.z)
          person.rotation.z = Math.sin(elapsed * .028 + index) * .17
          person.scale.setScalar(1 - progress * .21)
        }
      }
      riders.forEach((rider, index) => {
        const end = queueDistance(rider.index, cursor)
        placeRider(rider, mix(startingDistances[index], end, eased(t)))
        rider.body.position.y += Math.abs(Math.sin(elapsed * .025 + index * .62)) * .068
      })
      if (!reduced) paint(false)
    })
    crowd.remove(...joining.map(rider => rider.body))
    model.setRemaining(prior - count)
    if (!reduced) paint(false)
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
    await animate(320, t => {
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
    await animate(reduced ? 0 : 157, t => {
      const bob = Math.sin(Math.PI * t) * .19
      bus.position.set(from.x + dx * bob, Math.sin(Math.PI * t) * .06, from.z + dz * bob)
      paint()
    })
    bus.position.copy(from)
    paint()
  }

  return { resize, sync, setReducedMotion, setAmbientPaused, hitRect, berthRect, enter, board, depart, bump }
}

export type GameScene = ReturnType<typeof createScene>
