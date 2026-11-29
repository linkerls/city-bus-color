import { initialState, outcome, prepareDispatch, type Level, type State } from '../src/rules'

export function solve(level: Level, start = initialState(level), limit = 100_000):
  { status: 'solved'; moves: string[]; visited: number } |
  { status: 'unsolvable' | 'unverified'; visited: number } {
  const visited = new Set<string>()
  let unverified = false

  function search(state: State): string[] | null {
    const key = JSON.stringify([state.yard, state.cursor, state.berths])
    if (visited.has(key)) return null
    if (visited.size >= limit) {
      unverified = true
      return null
    }
    visited.add(key)
    const status = outcome(level, state)
    if (status === 'won') return []
    if (status === 'blocked') return null
    const children = state.yard.flatMap(id => {
      const attempt = prepareDispatch(level, state, id)
      return attempt.ok ? [attempt.dispatch] : []
    })
    children.sort((a, b) => b.state.cursor - a.state.cursor)
    for (const child of children) {
      const result = search(child.state)
      if (result) return [child.id, ...result]
      if (unverified) break
    }
    return null
  }

  const moves = search(start)
  if (moves) return { status: 'solved', moves, visited: visited.size }
  return { status: unverified ? 'unverified' : 'unsolvable', visited: visited.size }
}
