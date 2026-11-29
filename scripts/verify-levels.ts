import assert from 'node:assert/strict'
import data from '../src/levels.json'
import { colors, initialState, outcome, preview, type Level } from '../src/rules'
import { solve } from './solve'

const levels = data as Level[]
assert.equal(levels.length, 12)

for (const [index, level] of levels.entries()) {
  const label = `第 ${level.id} 关 ${level.title}`
  assert.equal(level.id, index + 1, label)
  assert.ok(level.lanes.length >= 2 && level.lanes.length <= 3, label)
  assert.ok(level.lanes.every(lane => lane.length >= 1 && lane.length <= 4), label)
  assert.ok(level.transferCapacity >= 1 && level.transferCapacity <= 2, label)
  const vehicles = level.lanes.flat()
  assert.equal(new Set(vehicles.map(vehicle => vehicle.id)).size, vehicles.length, label)
  assert.ok(vehicles.every(vehicle =>
    colors.includes(vehicle.color) && Number.isInteger(vehicle.seats) && vehicle.seats >= 2 && vehicle.seats <= 4), label)
  assert.equal(level.queues.length, 2, label)
  assert.ok(level.queues.every(queue => queue.length <= 12 && queue.every(color => colors.includes(color))), label)

  for (const color of colors) {
    const seats = vehicles.filter(vehicle => vehicle.color === color).reduce((sum, vehicle) => sum + vehicle.seats, 0)
    const passengers = level.queues.flat().filter(passenger => passenger === color).length
    assert.equal(passengers, seats, `${label} 的 ${color} 乘客与座位数不一致`)
  }

  const result = solve(level)
  assert.equal(result.status, 'solved', `${label} 搜索结果为 ${result.status}`)
  let state = initialState(level)
  for (const move of level.solution) {
    assert.ok(move.first === 0 || move.first === 1, label)
    assert.equal(outcome(level, state), 'playing', `${label} 在样例解结束前已结算`)
    const next = preview(level, state, move)
    assert.ok(next.ok, `${label} 的样例解无法发车 ${JSON.stringify(move)}`)
    state = next.dispatch.state
  }
  assert.equal(outcome(level, state), 'won', `${label} 的样例解未通关`)
  console.log(`${label}：${level.solution.length} 步，搜索访问 ${result.visited} 个状态`)
}
