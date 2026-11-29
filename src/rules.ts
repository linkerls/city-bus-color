export type Color = 'red' | 'blue' | 'green' | 'yellow'
export type Station = 0 | 1
export type Vehicle = { id: string; color: Color; seats: number }
export type Level = {
  id: number
  title: string
  tip: string
  queues: [Color[], Color[]]
  lanes: Vehicle[][]
  transferCapacity: number
  solution: Move[]
}
export type Transfer = { vehicle: Vehicle; remaining: number }
export type State = {
  heads: number[]
  queues: [number, number]
  transfer: (Transfer | null)[]
}
export type Move = { vehicleId: string; first: Station }
export type Candidate = Transfer & { source: 'garage' | 'transfer'; index: number }
export type Dispatch = {
  move: Move
  candidate: Candidate
  stops: { station: Station; count: number }[]
  remaining: number
  returnSlot: number | null
  state: State
}
export type Preview = { ok: true; dispatch: Dispatch } | { ok: false; reason: string }

export const colors: Color[] = ['red', 'blue', 'green', 'yellow']

export function initialState(level: Level): State {
  return {
    heads: level.lanes.map(() => 0),
    queues: [0, 0],
    transfer: Array.from({ length: level.transferCapacity }, () => null),
  }
}

export function candidates(level: Level, state: State): Candidate[] {
  const result: Candidate[] = []
  level.lanes.forEach((lane, index) => {
    const vehicle = lane[state.heads[index]]
    if (vehicle) result.push({ vehicle, remaining: vehicle.seats, source: 'garage', index })
  })
  state.transfer.forEach((entry, index) => {
    if (entry) result.push({ ...entry, source: 'transfer', index })
  })
  return result
}

function simulate(level: Level, state: State, candidate: Candidate, first: Station): Preview {
  let remaining = candidate.remaining
  const queues: State['queues'] = [...state.queues]
  const stops: Dispatch['stops'] = []
  const second: Station = first === 0 ? 1 : 0

  for (const station of [first, second]) {
    if (remaining === 0) break
    const queue = level.queues[station]
    let count = 0
    while (remaining > 0 && queue[queues[station]] === candidate.vehicle.color) {
      count++
      queues[station]++
      remaining--
    }
    stops.push({ station, count })
  }

  const heads = [...state.heads]
  const transfer = [...state.transfer]
  let returnSlot = null

  if (candidate.source === 'transfer') {
    if (remaining === candidate.remaining) {
      return { ok: false, reason: '这条路线接不到新乘客' }
    }
    transfer[candidate.index] = null
    if (remaining) returnSlot = candidate.index
  } else {
    heads[candidate.index]++
    if (remaining) {
      returnSlot = transfer.indexOf(null)
      if (returnSlot === -1) return { ok: false, reason: '周转位已满，这条路线无法接满' }
    }
  }

  if (returnSlot !== null) transfer[returnSlot] = { vehicle: candidate.vehicle, remaining }

  return {
    ok: true,
    dispatch: {
      move: { vehicleId: candidate.vehicle.id, first },
      candidate,
      stops,
      remaining,
      returnSlot,
      state: { heads, queues, transfer },
    },
  }
}

export function preview(level: Level, state: State, move: Move): Preview {
  const candidate = candidates(level, state).find(item => item.vehicle.id === move.vehicleId)
  if (!candidate) return { ok: false, reason: '只有车道最前面的车辆可以出库' }
  return simulate(level, state, candidate, move.first)
}

export function legalDispatches(level: Level, state: State): Dispatch[] {
  return candidates(level, state).flatMap(candidate =>
    ([0, 1] as const).flatMap(first => {
      const result = simulate(level, state, candidate, first)
      return result.ok ? [result.dispatch] : []
    }),
  )
}

export function passengersLeft(level: Level, state: State): number {
  return level.queues[0].length + level.queues[1].length - state.queues[0] - state.queues[1]
}

export function outcome(level: Level, state: State): 'playing' | 'won' | 'blocked' {
  if (passengersLeft(level, state) === 0 &&
      level.lanes.every((lane, index) => state.heads[index] === lane.length) &&
      state.transfer.every(entry => entry === null)) return 'won'
  if (!legalDispatches(level, state).length) return 'blocked'
  return 'playing'
}
