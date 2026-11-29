import { initialState, legalDispatches, outcome, type Level, type Move, type State } from '../src/rules'

function key(state: State): string {
  return JSON.stringify([
    state.queues,
    state.heads,
    state.transfer.map(entry => entry && [entry.vehicle.id, entry.remaining]),
  ])
}

export function solve(level: Level, start = initialState(level), limit = 100_000):
  { status: 'solved'; moves: Move[]; visited: number } |
  { status: 'unsolvable' | 'unverified'; visited: number } {
  const states: { state: State; parent: number; move?: Move }[] = [{ state: start, parent: -1 }]
  const visited = new Set([key(start)])
  for (let index = 0; index < states.length; index++) {
    const { state } = states[index]
    if (outcome(level, state) === 'won') {
      const moves: Move[] = []
      for (let cursor = index; states[cursor].move; cursor = states[cursor].parent) {
        moves.push(states[cursor].move!)
      }
      return { status: 'solved', moves: moves.reverse(), visited: visited.size }
    }
    for (const dispatch of legalDispatches(level, state)) {
      const id = key(dispatch.state)
      if (visited.has(id)) continue
      if (visited.size >= limit) return { status: 'unverified', visited: visited.size }
      visited.add(id)
      states.push({ state: dispatch.state, parent: index, move: dispatch.move })
    }
  }
  return { status: 'unsolvable', visited: visited.size }
}
