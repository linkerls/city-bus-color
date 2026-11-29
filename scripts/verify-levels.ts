import assert from 'node:assert/strict'
import data from '../src/levels.json'
import { colors, columns, directions, footprint, initialState, outcome, prepareDispatch, rows, type Level } from '../src/rules'
import { solve } from './solve'

const levels = data as Level[]
assert.equal(levels.length, 20)

for (const [index, level] of levels.entries()) {
  const label = `第 ${level.id} 关 ${level.title}`
  assert.equal(level.id, index + 1, label)
  assert.ok(Number.isInteger(level.berths) && level.berths >= 2 && level.berths <= 5, label)
  assert.ok(level.queue.every(color => colors.includes(color)), label)
  assert.equal(new Set(level.vehicles.map(item => item.id)).size, level.vehicles.length, label)
  const occupied = new Set<number>()
  for (const item of level.vehicles) {
    assert.ok(Object.hasOwn(directions, item.facing) && colors.includes(item.color), label)
    assert.ok([4, 6, 8].includes(item.seats) && item.length === (item.seats === 8 ? 3 : 2), label)
    for (const [x, z] of footprint(item)) {
      assert.ok(Number.isInteger(x) && Number.isInteger(z) && x >= 0 && x < columns && z >= 0 && z < rows, label)
      const key = z * columns + x
      assert.ok(!occupied.has(key), `${label} 车辆重叠`)
      occupied.add(key)
    }
  }
  for (const color of colors) {
    const capacity = level.vehicles.filter(vehicle => vehicle.color === color).reduce((sum, vehicle) => sum + vehicle.seats, 0)
    assert.equal(level.queue.filter(passenger => passenger === color).length, capacity, `${label} 的 ${color} 座位数不匹配`)
  }
  let state = initialState(level, true)
  for (const id of level.solution) {
    assert.equal(outcome(level, state), 'playing', label)
    const result = prepareDispatch(level, state, id)
    assert.ok(result.ok, `${label} 的样例解无法派出 ${id}`)
    state = result.dispatch.state
  }
  assert.equal(outcome(level, state), 'won', label)
  const result = solve(level)
  assert.equal(result.status, 'solved', `${label} 搜索结果为 ${result.status}`)
  console.log(`${label}：${level.vehicles.length} 辆车，${level.queue.length} 位乘客，${level.berths} 个泊位`)
}
