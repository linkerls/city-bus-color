import assert from 'node:assert/strict'
import { test } from 'node:test'
import data from '../src/levels.json'
import { footprint, initialState, obstruction, outcome, prepareDispatch, unlockBerth, type Level, type State } from '../src/rules'
import { solve } from './solve'

const levels = data as Level[]
const first = levels[0]

function dispatch(level: Level, state: State, id: string) {
  const result = prepareDispatch(level, state, id)
  assert.ok(result.ok, `无法派出 ${id}`)
  return result.dispatch
}

test('车辆只沿箭头前进，挡路的车离开后才能派出', () => {
  const start = initialState(first)
  const blue = first.vehicles.find(vehicle => vehicle.id === 'c')!
  assert.deepEqual(footprint(blue), [[2, 4], [2, 5]])
  assert.equal(obstruction(first, start, blue), 'a')
  assert.deepEqual(prepareDispatch(first, start, blue.id), { ok: false, reason: 'blocked', blocker: 'a' })
  const next = dispatch(first, start, 'a').state
  assert.equal(obstruction(first, next, blue), undefined)
  assert.deepEqual(start, initialState(first))
})

test('队首只上同色车，部分上车后占用原泊位', () => {
  const start = initialState(first)
  const red = dispatch(first, start, 'a')
  assert.deepEqual(red.stops, [{ kind: 'board', slot: 0, color: 'red', count: 2, remaining: 2 }])
  assert.deepEqual(red.state.berths, [{ id: 'a', remaining: 2 }, null])
  assert.equal(first.queue[red.state.cursor], 'yellow')
  assert.deepEqual(prepareDispatch(first, red.state, 'a'), { ok: false, reason: 'gone' })
})

test('一辆车入泊可触发多辆车连发，后续乘客沿队列补上', () => {
  const partial = dispatch(first, initialState(first), 'a')
  const chain = dispatch(first, partial.state, 'b')
  assert.deepEqual(chain.stops, [
    { kind: 'board', slot: 1, color: 'yellow', count: 4, remaining: 0 },
    { kind: 'depart', slot: 1, id: 'b' },
    { kind: 'board', slot: 0, color: 'red', count: 2, remaining: 0 },
    { kind: 'depart', slot: 0, id: 'a' },
  ])
  assert.deepEqual(chain.state.berths, [null, null])
  assert.equal(first.queue[chain.state.cursor], 'blue')
})

test('泊位耗尽会拥堵，可以回到上一次调度前', () => {
  const start = initialState(first)
  const before = dispatch(first, start, 'b').state
  const congested = dispatch(first, before, 'e').state
  assert.equal(outcome(first, congested), 'blocked')
  assert.deepEqual(prepareDispatch(first, congested, 'a'), { ok: false, reason: 'full' })
  assert.equal(outcome(first, before), 'playing')
  assert.equal(solve(first, before).status, 'solved')
})

test('同色候车优先补靠前的泊位，接满后余下乘客继续上另一辆车', () => {
  const level: Level = {
    ...first,
    berths: 4,
    queue: ['yellow', 'yellow', 'yellow', 'yellow', ...Array<Level['queue'][number]>(10).fill('red')],
    vehicles: [
      { id: 'x', color: 'red', seats: 4, length: 2, col: 0, row: 0, facing: 'W' },
      { id: 'y', color: 'red', seats: 6, length: 2, col: 0, row: 2, facing: 'W' },
      { id: 'z', color: 'yellow', seats: 4, length: 2, col: 0, row: 4, facing: 'W' },
    ],
  }
  const one = dispatch(level, initialState(level), 'x')
  const two = dispatch(level, one.state, 'y')
  const last = dispatch(level, two.state, 'z')
  assert.deepEqual(last.stops.filter(item => item.kind === 'board').map(item => [item.slot, item.count]), [[2, 4], [0, 4], [1, 6]])
  assert.equal(outcome(level, last.state), 'won')
})

test('最后一关放错车可以堵死，且初始状态有无道具解', () => {
  const level = levels.at(-1)!
  let state = initialState(level)
  let hasWrongTurn = false
  for (const id of level.solution) {
    const result = dispatch(level, state, id)
    hasWrongTurn ||= state.yard.some(other => {
      if (other === id) return false
      const alternative = prepareDispatch(level, state, other)
      return alternative.ok && outcome(level, alternative.dispatch.state) === 'blocked'
    })
    state = result.state
  }
  assert.equal(hasWrongTurn, true)
  assert.equal(outcome(level, state), 'won')
  assert.equal(solve(level).status, 'solved')
})

test('可解性搜索达到上限时标为待验证', () => {
  assert.equal(solve(first, initialState(first), 1).status, 'unverified')
})

test('第 3 关增加车辆、车型和泊位，且通关需要用到新增泊位', () => {
  const tutorial = levels[1]
  const rush = levels[2]
  assert.ok(rush.vehicles.length >= tutorial.vehicles.length * 2)
  assert.equal(rush.berths, tutorial.berths * 2)
  assert.equal(new Set(rush.vehicles.map(vehicle => vehicle.facing)).size, 4)
  assert.equal(new Set(rush.vehicles.map(vehicle => vehicle.seats)).size, 3)
  assert.equal(solve(rush).status, 'solved')
  assert.equal(solve({ ...rush, berths: rush.berths - 1 }).status, 'unsolvable')
})

test('锁定泊位不参与发车，解锁指定泊位后可继续疏散', () => {
  const start = initialState(first, true)
  const parked = dispatch(first, start, 'b').state
  const congested = dispatch(first, parked, 'e').state
  assert.equal(outcome(first, congested), 'blocked')
  assert.equal(congested.berths[2], 'locked')
  const reopened = unlockBerth(congested, 2)
  assert.equal(outcome(first, reopened), 'playing')
  assert.equal(dispatch(first, reopened, 'a').slot, 2)
  assert.equal(congested.berths[2], 'locked')
  assert.equal(unlockBerth(reopened, 2), reopened)
})

test('可单独解锁两个奖励泊位中的第二个，且锁定泊位不妨碍通关', () => {
  const level = levels[7]
  const start = initialState(level, true)
  const reopened = unlockBerth(start, level.berths + 1)
  assert.deepEqual(reopened.berths.slice(-2), ['locked', null])

  let state = start
  for (const id of level.solution) state = dispatch(level, state, id).state
  assert.deepEqual(state.berths.slice(-2), ['locked', 'locked'])
  assert.equal(outcome(level, state), 'won')
})
