import { colors, type Candidate, type Color, type Dispatch, type Level, type State, type Station, type Vehicle } from './rules'

export const width = 480
export const height = 474
export const palette = {
  red: { name: '红色', icon: '●', body: '#e66957', dark: '#a33d34', pale: '#f9c0af' },
  blue: { name: '蓝色', icon: '▲', body: '#5789cf', dark: '#325693', pale: '#b2d5ff' },
  green: { name: '绿色', icon: '■', body: '#5f9f63', dark: '#346347', pale: '#bbedac' },
  yellow: { name: '黄色', icon: '★', body: '#eeae46', dark: '#86541c', pale: '#ffe4a0' },
} satisfies Record<Color, { name: string; icon: string; body: string; dark: string; pale: string }>

export type Point = { x: number; y: number }
export type BoardVehicle = Candidate & Point & { blocked: boolean }
export type Frame = {
  point: Point
  remaining: number
  removed: [number, number]
  riders: { from: Point; progress: number; color: Color }[]
  scale: number
}

export function transferPoint(index: number, capacity: number): Point {
  return { x: 240 + (index - (capacity - 1) / 2) * 96, y: 245 }
}

function garageY(lanes: number, index: number): number {
  return lanes === 2 ? 366 + index * 57 : 345 + index * 48
}

export function vehiclesOnBoard(level: Level, state: State): BoardVehicle[] {
  const items: BoardVehicle[] = []
  level.lanes.forEach((lane, index) => {
    lane.slice(state.heads[index]).forEach((vehicle, position) => {
      items.push({
        vehicle, remaining: vehicle.seats, source: 'garage', index,
        x: 120 + position * 90, y: garageY(level.lanes.length, index),
        blocked: position !== 0,
      })
    })
  })
  state.transfer.forEach((entry, index) => {
    if (entry) items.push({
      ...entry, ...transferPoint(index, level.transferCapacity), source: 'transfer', index, blocked: false,
    })
  })
  return items
}

export function stopPoint(station: Station): Point {
  return { x: station === 0 ? 119 : 361, y: 179 }
}

export function queuePoint(station: Station, position: number): Point {
  return { x: (station === 0 ? 39 : 281) + position % 6 * 32, y: 81 + Math.floor(position / 6) * 39 }
}

const font = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif'

export function createBoard(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D unavailable')
  const ctx = context

  function rect(x: number, y: number, w: number, h: number, radius: number, fill: string, stroke?: string) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke() }
  }

  function line(points: Point[], color: string, size = 1, dash: number[] = []) {
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    points.slice(1).forEach(point => ctx.lineTo(point.x, point.y))
    ctx.strokeStyle = color
    ctx.lineWidth = size
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.setLineDash(dash)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.lineWidth = 1
  }

  function ellipse(x: number, y: number, rx: number, ry: number, fill: string) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
  }

  function label(value: string, x: number, y: number, size: number, fill: string, weight = 700, align: CanvasTextAlign = 'left') {
    ctx.font = `${weight} ${size}px ${font}`
    ctx.fillStyle = fill
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(value, x, y)
  }

  function rider(color: Color, x: number, y: number, leading = false, scale = 1) {
    const paint = palette[color]
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    if (leading) {
      ellipse(0, 0, 15, 17, '#ffffff')
      ellipse(0, 0, 13.2, 15.2, paint.pale)
    }
    ellipse(0, 11, 10, 3.5, '#213e3328')
    rect(-7, 3, 5, 8, 2, paint.dark)
    rect(2, 3, 5, 8, 2, paint.dark)
    rect(-9, -5, 18, 13, 5, paint.dark)
    rect(-8, -5, 16, 11, 4, paint.body)
    ellipse(0, -8, 6.8, 6.8, '#fff0d7')
    ellipse(0, -11, 6.3, 3.6, paint.dark)
    label(paint.icon, 0, 2, 9, '#fffdf5', 800, 'center')
    ctx.restore()
  }

  function bus(vehicle: Vehicle, remaining: number, x: number, y: number, selected: boolean, blocked: boolean, scale = 1) {
    const paint = palette[vehicle.color]
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    if (selected) {
      rect(-43, -23, 86, 46, 12, '#fffbe4', '#f7dc88')
      rect(-39, -20, 78, 40, 9, '#ffe8a7')
    }
    ctx.globalAlpha = blocked ? 0.62 : 1
    rect(-35, -14, 72, 34, 10, '#142c3945')
    for (const wheel of [-22, 23]) {
      rect(wheel - 7, -19, 14, 7, 3, '#293345')
      rect(wheel - 7, 12, 14, 7, 3, '#293345')
    }
    rect(-36, -16, 72, 32, 9, paint.dark)
    rect(-34, -15, 68, 27, 8, paint.body)
    rect(-19, -12, 50, 22, 5, paint.pale)
    rect(-31, -10, 11, 19, 4, '#324b57')
    rect(-29, -8, 6, 14, 2, '#8eb7bb')
    rect(-34, -11, 3, 5, 1, '#fff3c9')
    rect(-34, 6, 3, 5, 1, '#fff3c9')
    label(paint.icon, -11, -1, 13, paint.dark, 900, 'center')
    label(String(remaining), 1, -1, 12, paint.dark, 900, 'center')
    for (let i = 0; i < vehicle.seats; i++) {
      ellipse(12 + i % 2 * 8, -5 + Math.floor(i / 2) * 8, 2.7, 2.7, i < vehicle.seats - remaining ? paint.dark : '#fffcf0')
    }
    ctx.restore()
  }

  function tree(x: number, y: number, size: number) {
    ellipse(x + size * .19, y + size * .24, size, size * .67, '#40745d2d')
    ellipse(x, y, size, size * .87, '#51856a')
    ellipse(x - size * .12, y - size * .19, size * .86, size * .72, '#79aa76')
    ellipse(x - size * .36, y - size * .39, size * .24, size * .17, '#a5c68c')
  }

  function stationCard(level: Level, state: State, station: Station, removed: number, tutorial: boolean) {
    const x = station === 0 ? 15 : 257
    const accent = station === 0 ? '#285974' : '#92553f'
    const queue = level.queues[station].slice(state.queues[station] + removed)
    rect(x, 20, 208, 125, 14, '#678e7140')
    rect(x, 14, 208, 125, 13, '#f7f1df', '#d6d5bb')
    rect(x, 14, 208, 42, 13, accent)
    rect(x, 39, 208, 17, 0, accent)
    rect(x + 10, 22, 25, 25, 7, '#fffcf2')
    label(station === 0 ? 'A' : 'B', x + 22.5, 35, 16, accent, 900, 'center')
    label('候车站', x + 44, 36, 15, '#fffcf2', 800)
    label(`${queue.length} 人`, x + 193, 36, 13, '#fffcf2', 600, 'right')
    for (let i = 0; i < 12; i++) {
      const { x: px, y: py } = queuePoint(station, i)
      if (i < queue.length) {
        if (i === 0 && tutorial && station === 0) ellipse(px, py, 17, 19, '#f0bf56')
        rider(queue[i], px, py, i === 0)
      } else {
        ellipse(px, py + 7, 3, 1.8, '#ddd9c5')
      }
    }
    if (!queue.length) {
      rect(x + 60, 82, 88, 27, 7, '#e8efdd')
      label('已接完', x + 104, 96, 14, '#476d55', 700, 'center')
    }
    rect(x + 16, 132, 176, 5, 2, station === 0 ? '#9bb8c4' : '#d5a58f')
    for (let stripe = 0; stripe < 5; stripe++) {
      rect(x + 55 + stripe * 14, 148, 8, 4, 1, '#f6ead2')
    }
  }

  function paint(level: Level, state: State, selected: string | null, tutorial: boolean, dispatch?: Dispatch, frame?: Frame, routeFirst?: Station) {
    const size = canvas.getBoundingClientRect().width
    const pixelWidth = Math.max(1, Math.round(size * Math.min(devicePixelRatio || 1, 3)))
    const pixelHeight = Math.round(pixelWidth * height / width)
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }
    ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0)

    rect(0, 0, width, height, 0, '#b6cfa3')
    for (let index = 0; index < 112; index++) {
      const x = (index * 79 + 12) % width
      const y = (index * 37 + 19) % height
      ellipse(x, y, index % 3 + 0.8, 1, index % 2 ? '#88ae7b66' : '#e9ecd288')
    }

    rect(-8, 149, 496, 62, 10, '#e4d7b9')
    rect(-8, 156, 496, 48, 7, '#586a67')
    rect(-8, 160, 496, 40, 7, '#647873')
    rect(37, 194, 39, 115, 8, '#deceb0')
    rect(43, 196, 27, 113, 6, '#647873')
    line([{ x: 3, y: 180 }, { x: 477, y: 180 }], '#ced2b7', 2, [9, 10])
    line([{ x: 56, y: 206 }, { x: 56, y: 300 }], '#d8dbbe', 2, [7, 9])
    for (const x of [100, 342]) {
      rect(x, 161, 38, 36, 5, '#4e625d')
      for (let index = 0; index < 4; index++) rect(x + 5 + index * 8, 166, 3, 25, 1, '#e4d8a5')
    }

    rect(101, 213, 278, 70, 12, '#dfe8ca', '#a0b38d')
    rect(107, 219, 266, 58, 9, '#739082')
    rect(110, 222, 260, 52, 7, '#81998a')
    for (let index = 0; index < level.transferCapacity; index++) {
      const point = transferPoint(index, level.transferCapacity)
      ctx.setLineDash([4, 3])
      rect(point.x - 39, point.y - 19, 78, 38, 8, '#668778', '#d6e4bc')
      ctx.setLineDash([])
      if (!state.transfer[index]) label('P', point.x, point.y, 18, '#e3ebcc', 800, 'center')
    }
    rect(177, 271, 126, 25, 7, '#e5ebd1', '#a7bb95')
    label(`周转位  ${state.transfer.filter(Boolean).length}/${level.transferCapacity}`, 240, 284, 14, '#2e584c', 800, 'center')
    tree(20, 227, 12)
    tree(24, 256, 9)
    tree(418, 233, 12)
    tree(447, 249, 17)
    tree(407, 268, 8)
    tree(455, 220, 9)
    for (const [x, y] of [[28, 280], [419, 253], [434, 276], [469, 260]]) {
      ellipse(x, y, 3, 2, '#f8dc85')
      ellipse(x - 3, y + 4, 2, 1.5, '#f9ebbd')
    }

    rect(13, 310, 454, 152, 13, '#5875644a')
    rect(13, 305, 454, 151, 13, '#536b68', '#405d59')
    rect(19, 311, 442, 139, 9, '#647974')
    rect(19, 311, 48, 139, 8, '#516963')
    rect(19, 300, 76, 24, 6, '#344f49')
    label('出库口', 57, 312, 13, '#fff5df', 800, 'center')
    level.lanes.forEach((lane, index) => {
      const y = garageY(level.lanes.length, index)
      rect(71, y - 20, 370, 40, 7, '#536963')
      rect(81, y - 20, 78, 40, 7, '#738b7d', '#8fa396')
      label('‹', 63, y - 1, 30, '#e9dab0', 700, 'center')
      label(String(index + 1), 39, y, 15, '#e2e8d1', 800, 'center')
      for (let slot = 1; slot < 4; slot++) {
        line([{ x: 75 + slot * 90, y: y - 14 }, { x: 75 + slot * 90, y: y + 14 }], '#b9c0a8', 1, [2, 4])
      }
      if (state.heads[index] === lane.length) label('车道已清空', 203, y, 14, '#e0e9d8', 600, 'center')
    })

    stationCard(level, state, 0, frame?.removed[0] ?? 0, tutorial)
    stationCard(level, state, 1, frame?.removed[1] ?? 0, false)
    for (const entry of vehiclesOnBoard(level, state)) {
      if (dispatch?.candidate.vehicle.id === entry.vehicle.id) continue
      const highlighted = tutorial && entry.vehicle.id === level.lanes[0][0].id
      bus(entry.vehicle, entry.remaining, entry.x, entry.y, selected === entry.vehicle.id || highlighted, entry.blocked)
    }
    if (selected && routeFirst !== undefined && !frame) {
      const origin = vehiclesOnBoard(level, state).find(entry => entry.vehicle.id === selected)
      const stop = stopPoint(routeFirst)
      if (origin) {
        const route = [{ x: origin.x - 43, y: origin.y }, { x: 56, y: origin.y }, { x: 56, y: stop.y }, stop]
        line(route, '#fff0aa', 3, [5, 7])
        ellipse(stop.x, stop.y, 5, 5, '#f4d276')
      }
    }
    if (dispatch && frame) {
      bus(dispatch.candidate.vehicle, frame.remaining, frame.point.x, frame.point.y, true, false, frame.scale)
      frame.riders.forEach(({ from, progress, color }) => {
        rider(color, from.x + (frame.point.x - from.x) * progress,
          from.y + (frame.point.y - from.y) * progress - Math.sin(Math.PI * progress) * 12, false, 1 - progress * 0.38)
      })
    }
  }

  return paint
}

export const colorLegend = colors.map(color => palette[color])
