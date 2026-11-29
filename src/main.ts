import './style.css'
import data from './levels.json'
import { palette } from './models'
import { createScene, type GameScene } from './scene'
import { exportEvents, readLocal, record, writeLocal } from './local'
import { setAudioPreferences, sound, unlockAudio } from './audio'
import { columns, footprint, initialState, obstruction, outcome, prepareDispatch, rows, unlockBerth, type Level, type State, type Vehicle } from './rules'

const levels = data as Level[]
const arrows = { N: '↑', E: '→', S: '↓', W: '←' }
const directions = { N: '上', E: '右', S: '下', W: '左' }
const icons = {
  bus: '<rect x="4" y="4" width="16" height="14" rx="4"/><path d="M4 11h16M8 18v2m8-2v2M8 15h.01m8 0h.01"/>',
  map: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  muted: '<path d="M11 5 6 9H3v6h3l5 4zM16 10l5 5m0-5-5 5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3 4 0 1 3 3 1 3 2-1 4v2l1 2-3 3-3-1-3 2-3-2-3 1-3-3 1-2v-2L3 9l3-2 3-1z" transform="translate(1 1) scale(.92)"/>',
  undo: '<path d="m9 5-5 5 5 5m-5-5h10a5 5 0 0 1 0 10h-3"/>',
  restart: '<path d="M4 10a8 8 0 1 1 .8 6M4 4v6h6"/>',
  rider: '<circle cx="12" cy="7" r="3"/><path d="M5 20v-1a7 7 0 0 1 14 0v1z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/>',
  paw: '<ellipse cx="5" cy="9" rx="1.65" ry="2.2"/><ellipse cx="10" cy="5" rx="1.6" ry="2.2"/><ellipse cx="15" cy="5" rx="1.6" ry="2.2"/><ellipse cx="20" cy="9" rx="1.65" ry="2.2"/><path d="M6 17c0-2 2.1-3 3.4-4.3 1.8-1.8 4.9-1.8 6.5.2 1.3 1.5 3.1 2.1 3.1 4.2 0 2.8-2.7 3.6-5 2.2-1-.6-2-.6-3.1.1C8.8 20.6 6 19.7 6 17Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 2.3m0 3h.01"/>',
}
function icon(name: keyof typeof icons) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
}

document.querySelector('#app')!.innerHTML = `
  <main class="shell">
    <header class="topbar">
      <div class="brand"><span class="logo">${icon('bus')}</span>小城接驳站</div>
      <nav class="header-actions" aria-label="游戏选项">
        <button type="button" class="icon-button" id="sound" aria-label="音效"></button>
        <button type="button" class="icon-button" id="settings" aria-label="设置">${icon('settings')}</button>
      </nav>
    </header>
    <section class="level-header" aria-labelledby="level-title">
      <div><p id="level-number"></p><h1 id="level-title"></h1></div>
      <button type="button" id="levels" class="map-button">${icon('map')}关卡</button>
    </section>

    <div class="hud">
      <div class="hud-card hud-riders">${icon('rider')}<span>候车 <strong id="riders-left"></strong></span><span id="queue-head"></span></div>
      <div class="hud-card hud-docks"><span class="parking-icon" aria-hidden="true">P</span><span>空泊位 <strong id="free-spots"></strong></span><div id="spots" aria-label="泊位"></div></div>
    </div>

    <section id="game" class="game-board" aria-label="接驳站和车场">
      <canvas id="board" aria-hidden="true"></canvas>
      <div id="flat-station" aria-hidden="true" hidden></div>
      <div id="berth-buttons" class="berth-buttons" aria-label="待解锁车位"></div>
      <div id="vehicles" class="vehicle-buttons" aria-label="车场车辆"></div>
      <span id="scene-banner" class="scene-banner" aria-hidden="true" hidden></span>
      <div id="board-summary" class="sr-only"></div>
    </section>
    <div class="console-tools">
    <p id="status" aria-live="polite"></p>
    <nav class="board-tools" aria-label="棋局操作">
      <button type="button" id="undo">${icon('undo')}撤销</button>
      <button type="button" id="restart">${icon('restart')}重开</button>
      <button type="button" id="help">${icon('help')}玩法</button>
      <button type="button" id="terminal-action" class="primary" hidden></button>
    </nav>
    </div>
  </main>
  <dialog id="dialog" aria-labelledby="dialog-title">
    <div class="dialog-card">
      <div class="dialog-head"><h2 id="dialog-title"></h2><button type="button" class="icon-button" id="close-dialog" aria-label="关闭">${icon('close')}</button></div>
      <div id="dialog-body" tabindex="-1"></div>
    </div>
  </dialog>
`

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}
const canvas = el<HTMLCanvasElement>('board')
let scene: GameScene | undefined
try {
  scene = createScene(canvas)
} catch {
  el('game').classList.add('is-flat')
  el('flat-station').hidden = false
  canvas.hidden = true
}

const savedUnlock = readLocal('arcade-unlocked', 1)
let unlocked = Number.isInteger(savedUnlock) ? Math.max(1, Math.min(levels.length, savedUnlock)) : 1
const savedLevel = readLocal('arcade-level', 1)
let level = levels[(savedLevel >= 1 && savedLevel <= unlocked ? savedLevel : 1) - 1] ?? levels[0]
let state = initialState(level, true)
let history: State[] = []
let status = outcome(level, state)
let muted = readLocal<boolean>('muted', false) === true
let music = readLocal<boolean>('music-on', true)
let effects = readLocal<boolean>('effects-on', true)
setAudioPreferences({ muted, music, effects })
document.addEventListener('click', unlockAudio, { capture: true })
let reduced = readLocal('reducedMotion', matchMedia('(prefers-reduced-motion: reduce)').matches) === true
let active: string | null = null
let pending: string | null = null
let bannerTimer: number | undefined
let unlockTimer: number | undefined
let unlockRequest: { slot: number; end: number } | undefined
const dialog = el<HTMLDialogElement>('dialog')
const dialogBody = el('dialog-body')
const buttons = el('vehicles')

function setSound(value: boolean) {
  muted = value
  writeLocal('muted', muted)
  setAudioPreferences({ muted, music, effects })
  unlockAudio()
  renderSound()
}

function renderSound() {
  const button = el('sound')
  button.innerHTML = icon(muted ? 'muted' : 'volume')
  button.setAttribute('aria-label', muted ? '打开声音' : '静音')
  button.setAttribute('aria-pressed', String(muted))
}

function message(text: string) {
  el('status').textContent = text
}

function banner(text: string, type: 'good' | 'bad') {
  const overlay = el('scene-banner')
  window.clearTimeout(bannerTimer)
  overlay.hidden = true
  if (!text || reduced) return
  overlay.textContent = text
  overlay.dataset.type = type
  overlay.hidden = false
  bannerTimer = window.setTimeout(() => { overlay.hidden = true }, 920)
}

function flatBerthRect(slot: number, total: number) {
  const stride = 92 / total
  return { left: 4 + stride * slot + .6, top: 32.2, width: stride - 1.2, height: 10.1 }
}

function renderHud(cursor = state.cursor, slots = state.berths) {
  el('riders-left').textContent = String(level.queue.length - cursor)
  const free = slots.filter(slot => slot === null).length
  const open = slots.filter(slot => slot !== 'locked').length
  el('free-spots').textContent = `${free}/${open}`
  el('free-spots').closest('.hud-card')!.classList.toggle('warning', free <= 1)
  const next = level.queue[cursor]
  const chip = el('queue-head')
  chip.hidden = !next
  if (next) {
    const paint = palette[next]
    chip.style.setProperty('--chip', paint.body)
    chip.style.setProperty('--chip-ink', paint.dark)
    chip.textContent = paint.icon
    chip.title = `队首：${paint.name}`
    chip.setAttribute('aria-label', chip.title)
  }
  el('spots').innerHTML = slots.map((slot, index) => {
    if (slot === 'locked') return `<span class="spot-locked" title="泊位 ${index + 1} 待解锁"></span>`
    const bus = level.vehicles.find(item => item.id === slot?.id)
    return bus
      ? `<span style="--chip:${palette[bus.color].body}" title="泊位 ${index + 1}：${palette[bus.color].name}车余 ${slot!.remaining} 座">${slot!.remaining}</span>`
      : `<span title="泊位 ${index + 1} 空置"></span>`
  }).join('')
  if (!scene) {
    const waiting = level.queue.slice(cursor, cursor + 30)
    const lanes = [0, 1].map(side => `<div>${waiting.map((color, index) =>
      (cursor + index) % 2 === side ? `<i${index === 0 ? ' class="next-rider"' : ''} style="--chip:${palette[color].body};--stride:${index * -.09}s">${palette[color].icon}</i>` : ''
    ).join('')}</div>`).join('')
    el('flat-station').innerHTML = `<div class="flat-queue">${lanes}</div>
      <div class="flat-dock">${slots.map((slot, index) => {
        if (slot === 'locked') return ''
        const bus = level.vehicles.find(item => item.id === slot?.id)
        const { left, top, width, height } = flatBerthRect(index, slots.length)
        return `<b style="left:${left}%;top:${top}%;width:${width}%;height:${height}%;${bus ? `--chip:${palette[bus.color].body}` : ''}">${bus ? `${palette[bus.color].icon} ${slot!.remaining}` : '·'}</b>`
      }).join('')}</div>`
  }
}

function renderBerthButtons() {
  const overlay = el('berth-buttons')
  overlay.replaceChildren()
  if (status === 'won') return
  state.berths.forEach((slot, index) => {
    if (slot !== 'locked') return
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'berth-hit'
    button.dataset.berth = String(index)
    button.setAttribute('aria-label', `解锁 ${index + 1} 号车位`)
    button.innerHTML = `${icon('lock')}<span>解锁</span>`
    const rect = scene?.berthRect(index, state.berths.length) ?? flatBerthRect(index, state.berths.length)
    Object.assign(button.style, { left: `${rect.left}%`, top: `${rect.top}%`, width: `${rect.width}%`, height: `${rect.height}%` })
    button.onclick = () => startUnlock(index)
    overlay.append(button)
  })
}

function flatRect(vehicle: Vehicle) {
  const cells = footprint(vehicle)
  const minCol = Math.min(...cells.map(([x]) => x))
  const minRow = Math.min(...cells.map(([, z]) => z))
  const wide = vehicle.facing === 'W' || vehicle.facing === 'E'
  return {
    left: 5 + minCol * 90 / columns,
    top: 46 + minRow * 48 / rows,
    width: 86 / columns * (wide ? vehicle.length : 1),
    height: 45 / rows * (wide ? 1 : vehicle.length),
  }
}

function renderButtons() {
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.vehicle : undefined
  buttons.replaceChildren()
  const visibleVehicles = level.vehicles.filter(vehicle => state.yard.includes(vehicle.id))
  for (const vehicle of visibleVehicles) {
    const paint = palette[vehicle.color]
    const blocked = !!obstruction(level, state, vehicle)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'vehicle-hit'
    button.dataset.vehicle = vehicle.id
    button.dataset.blocked = String(blocked)
    if (level.id === 1 && !history.length && !blocked && vehicle.color === level.queue[state.cursor]) {
      button.classList.add('is-tutorial')
    }
    const rect = scene?.hitRect(vehicle) ?? flatRect(vehicle)
    Object.assign(button.style, { left: `${rect.left}%`, top: `${rect.top}%`, width: `${rect.width}%`, height: `${rect.height}%` })
    button.style.setProperty('--vehicle', paint.body)
    button.style.setProperty('--vehicle-edge', paint.dark)
    button.disabled = status !== 'playing' || active === vehicle.id
    button.setAttribute('aria-label', `${paint.name}车，${vehicle.seats} 座，朝${directions[vehicle.facing]}${blocked ? '，被挡住' : ''}`)
    if (!scene) button.textContent = `${arrows[vehicle.facing]} ${vehicle.seats}`
    button.onclick = () => { void launch(vehicle.id) }
    buttons.append(button)
    if (focused === vehicle.id && !button.disabled) button.focus({ preventScroll: true })
  }
  const summary = level.queue.slice(state.cursor, state.cursor + 10).map(color => palette[color].name).join('、')
  el('board-summary').textContent = summary ? `队首先后顺序：${summary}` : '所有乘客已接走。'
}

function controls() {
  const busy = !!active || !!unlockRequest
  el('berth-buttons').querySelectorAll('button').forEach(button => { button.disabled = busy })
  el<HTMLButtonElement>('undo').disabled = !history.length || busy
  el<HTMLButtonElement>('restart').disabled = busy
  el<HTMLButtonElement>('levels').disabled = busy
  const terminal = el('terminal-action')
  terminal.hidden = status === 'playing'
  terminal.textContent = status === 'blocked' ? state.berths.includes('locked') ? '加开车位' : '撤销一步' : level.id < levels.length ? '下一关' : '选择关卡'
}

function render() {
  el('level-title').textContent = level.title
  el('level-number').textContent = `第 ${String(level.id).padStart(2, '0')} 关 / ${levels.length}`
  renderHud()
  renderButtons()
  renderBerthButtons()
  renderSound()
  controls()
}

function begin(id: number) {
  if (active || unlockRequest) return
  dialog.close()
  level = levels[id - 1]
  state = initialState(level, true)
  status = 'playing'
  history = []
  pending = null
  scene?.sync(level, state, true)
  render()
  message(level.tip)
  banner('', 'good')
  writeLocal('arcade-level', id)
  record('level_start', id)
}

function undo() {
  if (active || unlockRequest || !history.length) return
  dialog.close()
  state = history.pop()!
  status = outcome(level, state)
  pending = null
  scene?.sync(level, state)
  render()
  banner('', 'good')
  message('已撤销上一辆车。')
  record('undo', level.id)
}

function restart() {
  if (active || unlockRequest) return
  record('restart', level.id)
  begin(level.id)
}

async function launch(id: string) {
  if (status !== 'playing' || unlockRequest) return
  if (active) {
    if (id !== active) {
      pending = id
      buttons.querySelectorAll('.is-pending').forEach(button => button.classList.remove('is-pending'))
      buttons.querySelector(`[data-vehicle="${id}"]`)?.classList.add('is-pending')
    }
    return
  }
  const attempt = prepareDispatch(level, state, id)
  const vehicle = level.vehicles.find(bus => bus.id === id)
  if (!vehicle) return
  active = id
  controls()
  if (!attempt.ok) {
    if (attempt.reason === 'blocked') {
      message('前面被挡住了，先挪开那辆车。')
      banner('挡住了', 'bad')
      sound('blocked')
      const blocker = buttons.querySelector(`[data-vehicle="${attempt.blocker}"]`)
      blocker?.classList.add('is-blocker')
      await scene?.bump(vehicle, reduced)
      blocker?.classList.remove('is-blocker')
    } else if (attempt.reason === 'full') {
      message('泊位已满。')
    }
    active = null
    controls()
    playPending()
    return
  }

  buttons.querySelector(`[data-vehicle="${id}"]`)?.classList.add('is-departing')
  message('接驳中…')
  sound('dispatch')
  const plan = attempt.dispatch
  const visibleSlots = [...state.berths]
  let visibleCursor = state.cursor
  visibleSlots[plan.slot] = { id, remaining: vehicle.seats }
  renderHud(visibleCursor, visibleSlots)
  await scene?.enter(vehicle, plan.slot, reduced)
  let departures = 0
  for (const stop of plan.stops) {
    if (stop.kind === 'board') {
      const riderBus = visibleSlots[stop.slot]
      if (!riderBus || riderBus === 'locked') throw new Error('Boarding requires a parked vehicle')
      let played = 0
      const tick = () => {
        played++
        if (!reduced || played === 1) sound('board', played)
        visibleSlots[stop.slot] = { id: riderBus.id, remaining: riderBus.remaining - played }
        visibleCursor++
        renderHud(visibleCursor, visibleSlots)
      }
      if (scene) await scene.board(riderBus.id, stop.count, riderBus.remaining, reduced, tick)
      else {
        sound('board')
        visibleCursor += stop.count
        visibleSlots[stop.slot] = { id: riderBus.id, remaining: stop.remaining }
        renderHud(visibleCursor, visibleSlots)
      }
    } else {
      departures++
      sound('depart', departures)
      banner(departures === 1 ? '满座发车！' : `${departures} 连发！`, 'good')
      await scene?.depart(stop.id, reduced)
      visibleSlots[stop.slot] = null
      renderHud(visibleCursor, visibleSlots)
    }
  }

  history.push(state)
  state = plan.state
  active = null
  status = outcome(level, state)
  record('dispatch', level.id, { id, pickedUp: state.cursor - history.at(-1)!.cursor, departures })
  scene?.sync(level, state)
  if (status === 'won') {
    unlocked = Math.max(unlocked, Math.min(levels.length, level.id + 1))
    writeLocal('arcade-unlocked', unlocked)
    record('level_complete', level.id, { moves: history.length })
  } else if (status === 'blocked') {
    record('blocked', level.id)
  }
  render()
  if (status === 'playing') {
    message(departures > 1 ? `${departures} 辆满座连发！` : departures ? '满座发车，腾出一个泊位！' :
      state.cursor > history.at(-1)!.cursor ? '还没坐满，继续接下一批乘客。' : '车辆已入泊，等待同色乘客。')
    playPending()
  } else {
    pending = null
    message(status === 'won' ? '所有乘客都出发了！' : '泊位已满，队首没有合适的车。')
    showResult()
  }
}

function playPending() {
  const id = pending
  pending = null
  buttons.querySelectorAll('.is-pending').forEach(button => button.classList.remove('is-pending'))
  if (id && state.yard.includes(id)) void launch(id)
}

function openDialog(title: string, html: string) {
  el('dialog-title').textContent = title
  dialogBody.innerHTML = html
  if (!dialog.open) dialog.showModal()
}

function startUnlock(slot: number) {
  if (active || unlockRequest || status === 'won' || state.berths[slot] !== 'locked') return
  unlockRequest = { slot, end: performance.now() + 5000 }
  controls()
  dialog.classList.add('unlock-dialog')
  el('close-dialog').hidden = true
  openDialog('加开一个车位', `<div class="unlock-content">
    <div class="unlock-paw">${icon('paw')}</div>
    <p>请默念求求汪汪给我开通车位</p>
    <progress id="unlock-progress" max="5000" value="0" aria-label="车位解锁进度"></progress>
    <p class="unlock-time"><span id="unlock-seconds">5</span> 秒后自动开通</p>
  </div>`)
  dialogBody.focus({ preventScroll: true })
  updateUnlock()
}

function updateUnlock() {
  if (!unlockRequest) return
  window.clearTimeout(unlockTimer)
  const remaining = unlockRequest.end - performance.now()
  if (remaining > 0) {
    el<HTMLProgressElement>('unlock-progress').value = 5000 - remaining
    el('unlock-seconds').textContent = String(Math.ceil(remaining / 1000))
    unlockTimer = window.setTimeout(updateUnlock, Math.min(remaining, 70))
    return
  }
  const { slot } = unlockRequest
  unlockRequest = undefined
  state = unlockBerth(state, slot)
  history = history.map(snapshot => unlockBerth(snapshot, slot))
  status = outcome(level, state)
  dialog.classList.remove('unlock-dialog')
  el('close-dialog').hidden = false
  dialog.close()
  scene?.sync(level, state)
  render()
  banner('车位开通！', 'good')
  message(`${slot + 1} 号车位已开通，本局可继续发车。`)
  record('berth_unlocked', level.id, { slot })
}
dialog.addEventListener('cancel', event => {
  if (unlockRequest) event.preventDefault()
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && unlockRequest) updateUnlock()
})

function showLevels() {
  if (active) return
  openDialog('选择关卡', `<div class="level-grid">${levels.map(item => `
    <button type="button" data-level="${item.id}" ${item.id > unlocked ? 'disabled' : ''} ${item.id === level.id ? 'aria-current="true"' : ''}>
      <strong>${String(item.id).padStart(2, '0')}</strong><span>${item.title}</span><small>${item.id > unlocked ? '未解锁' : item.id === level.id ? '当前' : '可游玩'}</small>
    </button>`).join('')}</div>`)
  dialogBody.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(button => {
    button.onclick = () => {
      const id = Number(button.dataset.level)
      if (id === level.id && status === 'playing') dialog.close()
      else begin(id)
    }
  })
}

function showResult() {
  if (status === 'blocked') {
    const slot = state.berths.indexOf('locked')
    openDialog('泊位堵住了', `<p>队首乘客还在等车。${slot >= 0 ? '可以加开一个车位，让下一辆车进站。' : '撤销一步，试试先派另一辆车。'}</p>
      <div class="dialog-actions">
        ${slot >= 0 ? '<button type="button" id="result-unlock" class="primary">加开车位</button>' : ''}
        <button type="button" id="result-undo" class="${slot >= 0 ? 'secondary' : 'primary'}">撤销一步</button>
        <button type="button" id="result-restart" class="secondary">重新开始</button>
      </div>`)
    if (slot >= 0) el('result-unlock').onclick = () => startUnlock(slot)
    el('result-undo').onclick = undo
    el('result-restart').onclick = restart
    return
  }
  openDialog(level.id === levels.length ? '全线通关！' : '接驳完成！', `<p>成功送走 ${level.queue.length} 位乘客。${level.id < levels.length ? '下一站等你发车。' : '最后一班也顺利离站。'}</p>
    <div class="dialog-actions">${level.id < levels.length ? '<button type="button" id="next" class="primary">下一关</button>' : ''}
    <button type="button" id="result-levels" class="secondary">选择关卡</button></div>`)
  if (level.id < levels.length) el('next').onclick = () => begin(level.id + 1)
  el('result-levels').onclick = showLevels
}

el('terminal-action').onclick = () => {
  if (status === 'blocked') {
    const slot = state.berths.indexOf('locked')
    if (slot >= 0) startUnlock(slot)
    else undo()
  }
  else if (level.id < levels.length) begin(level.id + 1)
  else showLevels()
}
el('undo').onclick = undo
el('restart').onclick = restart
el('levels').onclick = showLevels
el('sound').onclick = () => setSound(!muted)
el('settings').onclick = () => {
  openDialog('游戏设置', `
    <label class="setting"><span>声音总开关</span><input id="setting-sound" type="checkbox" ${muted ? '' : 'checked'}></label>
    <label class="setting"><span>背景音乐</span><input id="setting-music" type="checkbox" ${music ? 'checked' : ''}></label>
    <label class="setting"><span>动作音效</span><input id="setting-effects" type="checkbox" ${effects ? 'checked' : ''}></label>
    <label class="setting"><span>减少动效</span><input id="setting-motion" type="checkbox" ${reduced ? 'checked' : ''}></label>
    <button type="button" id="export" class="secondary">导出本地试玩记录</button>`)
  el<HTMLInputElement>('setting-sound').onchange = event => setSound(!(event.target as HTMLInputElement).checked)
  el<HTMLInputElement>('setting-music').onchange = event => {
    music = (event.target as HTMLInputElement).checked
    writeLocal('music-on', music)
    setAudioPreferences({ muted, music, effects })
    unlockAudio()
  }
  el<HTMLInputElement>('setting-effects').onchange = event => {
    effects = (event.target as HTMLInputElement).checked
    writeLocal('effects-on', effects)
    setAudioPreferences({ muted, music, effects })
    unlockAudio()
  }
  el<HTMLInputElement>('setting-motion').onchange = event => {
    reduced = (event.target as HTMLInputElement).checked
    writeLocal('reducedMotion', reduced)
    document.documentElement.dataset.reducedMotion = String(reduced)
    scene?.setReducedMotion(reduced)
  }
  el('export').onclick = exportEvents
}
el('help').onclick = () => openDialog('怎么玩', `<ol class="help-list">
  <li>点车立即发车。车沿箭头直走，遇到挡路的车就要等它先离开。</li>
  <li>车会自动停进第一个空泊位。队首乘客只上同色车，车满就开走。</li>
  <li>没满的车会占着泊位。点带锁的车位，等五秒可为本局加开，也可以撤销或重开。</li>
</ol>`)
el('close-dialog').onclick = () => { if (!unlockRequest) dialog.close() }

document.documentElement.dataset.reducedMotion = String(reduced)
if (scene) {
  scene.resize()
  scene.setReducedMotion(reduced)
  canvas.addEventListener('webglcontextrestored', () => scene?.resize())
  new ResizeObserver(() => {
    scene?.resize()
    renderButtons()
    renderBerthButtons()
    controls()
  }).observe(canvas)
}
begin(level.id)
