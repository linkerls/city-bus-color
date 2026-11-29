import assert from 'node:assert/strict'
import { test } from 'node:test'
import data from '../src/levels.json'
import { initialState, outcome, preview, type Level, type State, type Station } from '../src/rules'
import { solve } from './solve'

const levels = data as Level[]
const sample = levels[2]

function send(level: Level, state: State, vehicleId: string, first: Station = 0) {
  const result = preview(level, state, { vehicleId, first })
  assert.ok(result.ok)
  return result.dispatch
}

test('首站坐满跳过次站，首站次序改变下一个队首', () => {
  const initial = initialState(sample)
  const a = send(sample, initial, '1-1', 0)
  const b = send(sample, initial, '1-1', 1)
  assert.deepEqual(a.stops, [{ station: 0, count: 2 }])
  assert.deepEqual(a.state.queues, [2, 0])
  assert.deepEqual(b.state.queues, [0, 2])
  assert.equal(a.returnSlot, null)
  assert.deepEqual(initial, initialState(sample))
})

test('被遮挡的车辆无法发出，规则预览不修改原状态', () => {
  const initial = initialState(sample)
  const before = structuredClone(initial)
  assert.equal(preview(sample, initial, { vehicleId: '1-2', first: 0 }).ok, false)
  assert.deepEqual(initial, before)
})

test('只接队首连续同色，回位保留已上车的乘客', () => {
  const level = levels[1]
  const first = send(level, initialState(level), '1-1')
  assert.deepEqual(first.stops, [{ station: 0, count: 1 }, { station: 1, count: 0 }])
  assert.equal(first.state.transfer[0]?.remaining, 1)
  assert.equal(preview(level, first.state, { vehicleId: '1-1', first: 0 }).ok, false)

  const red = send(level, first.state, '1-2')
  assert.equal(red.remaining, 0)
  assert.equal(red.state.transfer[0]?.remaining, 1)
  const blue = send(level, red.state, '1-1')
  assert.equal(blue.remaining, 0)
  assert.equal(blue.state.transfer[0], null)
})

test('周转位满时无法空车让道，可以派出能满载的车', () => {
  const wrong = send(sample, initialState(sample), '1-1', 1)
  const empty = send(sample, wrong.state, '1-2')
  assert.equal(empty.remaining, 2)
  assert.equal(empty.returnSlot, 0)
  assert.equal(preview(sample, empty.state, { vehicleId: '1-3', first: 0 }).ok, false)
  assert.equal(send(sample, empty.state, '2-1', 1).remaining, 0)
})

test('样板关先 A 可通，先 B 死局可撤回初始状态', () => {
  const start = initialState(sample)
  const a = send(sample, start, '1-1', 0)
  assert.equal(solve(sample, a.state).status, 'solved')

  const history = [start]
  let state = send(sample, start, '1-1', 1).state
  assert.equal(solve(sample, state).status, 'unsolvable')
  history.push(state)
  state = send(sample, state, '2-1', 1).state
  history.push(state)
  state = send(sample, state, '1-2', 0).state
  assert.equal(outcome(sample, state), 'blocked')
  while (history.length) state = history.pop()!
  assert.deepEqual(state, initialState(sample))
  assert.equal(outcome(sample, state), 'playing')
})

test('跨站补座和原位回位按实际剩余座数结算', () => {
  const level = levels[3]
  const start = initialState(level)
  assert.deepEqual(send(level, start, '1-1').stops, [{ station: 0, count: 1 }, { station: 1, count: 1 }])

  const multiStop: Level = {
    ...level,
    queues: [['blue', 'red', 'red', 'blue', 'green', 'green', 'blue', 'blue'], ['yellow', 'yellow']],
    lanes: [
      [{ id: 'b', color: 'blue', seats: 4 }, { id: 'r', color: 'red', seats: 2 }, { id: 'g', color: 'green', seats: 2 }],
      [{ id: 'y', color: 'yellow', seats: 2 }],
    ],
  }
  let state = send(multiStop, initialState(multiStop), 'b').state
  state = send(multiStop, state, 'r').state
  const reparked = send(multiStop, state, 'b')
  assert.equal(reparked.returnSlot, reparked.candidate.index)
  assert.equal(reparked.remaining, 2)
  assert.equal(reparked.state.transfer[0]?.remaining, 2)
})

test('第 10 关四座车要空车让道，第 12 关首趟先 B 无解', () => {
  const ten = levels[9]
  const start = initialState(ten)
  assert.equal(preview(ten, start, { vehicleId: '1-2', first: 0 }).ok, false)
  assert.ok(([0, 1] as const).every(first => send(ten, start, '1-1', first).stops.every(stop => stop.count === 0)))

  const final = levels[11]
  const finalStart = initialState(final)
  assert.equal(solve(final, send(final, finalStart, '1-1', 0).state).status, 'solved')
  assert.equal(solve(final, send(final, finalStart, '1-1', 1).state).status, 'unsolvable')
})

test('搜索到达上限时明确标为待验证', () => {
  assert.equal(solve(sample, initialState(sample), 1).status, 'unverified')
})
