export const columns = 8
export const rows = 7
export const colors = ['red', 'blue', 'lime', 'yellow', 'purple', 'pink'] as const
export type Color = typeof colors[number]
export const directions = {
  N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0],
} as const
export type Direction = keyof typeof directions
export type Vehicle = { id: string; color: Color; seats: number; col: number; row: number; facing: Direction; length: number }
export type Level = {
  id: number
  title: string
  tip: string
  berths: number
  queue: Color[]
  vehicles: Vehicle[]
  solution: string[]
}
export type Parked = { id: string; remaining: number }
export type Berth = Parked | 'locked' | null
export type State = { yard: string[]; cursor: number; berths: Berth[] }
export type Stop = { kind: 'board'; slot: number; count: number; color: Color; remaining: number }
  | { kind: 'depart'; slot: number; id: string }

export type Dispatch = { id: string; slot: number; stops: Stop[]; state: State }
export type Attempt = { ok: true; dispatch: Dispatch } | { ok: false; reason: 'blocked' | 'full' | 'gone'; blocker?: string }

export function initialState(level: Level, withBonusBerths = false): State {
  const berths = Array<Berth>(level.berths).fill(null)
  if (withBonusBerths) berths.push(...Array<Berth>(level.id < 8 ? 1 : 2).fill('locked'))
  return { yard: level.vehicles.map(vehicle => vehicle.id), cursor: 0, berths }
}

export function unlockBerth(state: State, slot: number): State {
  if (state.berths[slot] !== 'locked') return state
  const berths = [...state.berths]
  berths[slot] = null
  return { ...state, berths }
}

export function footprint(vehicle: Vehicle): [number, number][] {
  const [dx, dz] = directions[vehicle.facing]
  return Array.from({ length: vehicle.length }, (_, index) => [vehicle.col - index * dx, vehicle.row - index * dz])
}

export function obstruction(level: Level, state: State, vehicle: Vehicle): string | undefined {
  const occupied = new Map<number, string>()
  for (const item of level.vehicles) {
    if (item.id === vehicle.id || !state.yard.includes(item.id)) continue
    for (const [col, row] of footprint(item)) occupied.set(row * columns + col, item.id)
  }
  const [dx, dz] = directions[vehicle.facing]
  for (let col = vehicle.col + dx, row = vehicle.row + dz;
    col >= 0 && col < columns && row >= 0 && row < rows;
    col += dx, row += dz) {
    const blocker = occupied.get(row * columns + col)
    if (blocker) return blocker
  }
}

export function prepareDispatch(level: Level, state: State, id: string): Attempt {
  const vehicle = level.vehicles.find(item => item.id === id)
  if (!vehicle || !state.yard.includes(id)) return { ok: false, reason: 'gone' }
  const blocker = obstruction(level, state, vehicle)
  if (blocker) return { ok: false, reason: 'blocked', blocker }
  const slot = state.berths.indexOf(null)
  if (slot === -1) return { ok: false, reason: 'full' }

  const berths = [...state.berths]
  const stops: Stop[] = []
  berths[slot] = { id, remaining: vehicle.seats }
  let cursor = state.cursor
  while (cursor < level.queue.length) {
    const color = level.queue[cursor]
    const next = berths.findIndex(entry => entry && entry !== 'locked' && level.vehicles.find(item => item.id === entry.id)!.color === color)
    if (next === -1) break
    const entry = berths[next]
    if (!entry || entry === 'locked') break
    let remaining = entry.remaining
    while (remaining > 0 && level.queue[cursor] === color) {
      remaining--
      cursor++
    }
    stops.push({ kind: 'board', slot: next, count: entry.remaining - remaining, color, remaining })
    if (remaining === 0) {
      stops.push({ kind: 'depart', slot: next, id: entry.id })
      berths[next] = null
    } else {
      berths[next] = { ...entry, remaining }
    }
  }

  return { ok: true, dispatch: { id, slot, stops, state: { yard: state.yard.filter(item => item !== id), cursor, berths } } }
}

export function outcome(level: Level, state: State): 'playing' | 'won' | 'blocked' {
  if (!state.yard.length && state.cursor === level.queue.length && state.berths.every(entry => entry === null || entry === 'locked')) return 'won'
  if (state.berths.every(Boolean)) return 'blocked'
  if (!level.vehicles.some(item => state.yard.includes(item.id) && !obstruction(level, state, item))) return 'blocked'
  return 'playing'
}
