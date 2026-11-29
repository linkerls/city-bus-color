import './style.css'
import data from './levels.json'
import { animateDispatch } from './animation'
import { colorLegend, createBoard, height, palette, vehiclesOnBoard, width } from './board'
import { enableAudio, exportEvents, readLocal, record, sound, writeLocal } from './local'
import { initialState, outcome, passengersLeft, preview, type Dispatch, type Level, type State, type Station } from './rules'

const levels = data as Level[]
const stations = ['A', 'B'] as const
const icons = {
  bus: '<rect x="4" y="5" width="16" height="13" rx="4"/><path d="M4 12h16M8 18v2m8-2v2M8 15h.01m8 0h.01"/>',
  map: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  volume: '<path d="M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  muted: '<path d="M11 5 6 9H3v6h3l5 4zM16 10l5 5m0-5-5 5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3 4 0 1 3 3 1 3 2-1 4v2l1 2-3 3-3-1-3 2-3-2-3 1-3-3 1-2v-2L3 9l3-2 3-1z" transform="translate(1 1) scale(.92)"/>',
  undo: '<path d="m9 5-5 5 5 5m-5-5h10a5 5 0 0 1 0 10h-3"/>',
  restart: '<path d="M4 10a8 8 0 1 1 .8 6M4 4v6h6"/>',
  passenger: '<circle cx="12" cy="7" r="3"/><path d="M5 20v-1a7 7 0 0 1 14 0v1z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 2.3m0 3h.01"/>',
}
function icon(name: keyof typeof icons) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
}

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
  <main class="shell">
    <header class="topbar">
      <div class="brand"><span class="logo">${icon('bus')}</span><div>小城接驳站</div></div>
      <nav class="header-actions" aria-label="游戏选项">
        <button type="button" class="icon-button" id="sound" aria-label="音效"></button>
        <button type="button" class="icon-button" id="settings" aria-label="设置">${icon('settings')}</button>
      </nav>
    </header>

    <section class="level-header" aria-labelledby="level-title">
      <div>
        <div class="level-overline"><span id="level-number"></span><span class="divider"></span><span id="level-type"></span></div>
        <h1 id="level-title"></h1>
      </div>
      <button type="button" id="levels" class="map-button">${icon('map')}关卡</button>
    </section>
    <div class="progress-line" aria-label="关卡进度">
      <div class="progress-track" aria-hidden="true"><div id="progress-fill"></div></div>
      <span id="progress-count"></span>
    </div>

    <section class="game-board" aria-label="双站调度棋盘">
      <canvas id="board" width="${width}" height="${height}" aria-hidden="true"></canvas>
      <div id="vehicles" class="vehicle-buttons" aria-label="车辆"></div>
      <div id="board-summary" class="sr-only"></div>
    </section>
    <div class="board-tools">
      <div class="legend" aria-label="颜色图例">
        ${colorLegend.map(paint => `<span title="${paint.name}" style="--legend-color:${paint.dark};--legend-back:${paint.pale}" aria-label="${paint.name}">${paint.icon}</span>`).join('')}
      </div>
      <div class="edit-actions">
        <button type="button" id="undo">${icon('undo')}撤销</button>
        <button type="button" id="restart">${icon('restart')}重开</button>
      </div>
    </div>

    <section class="dispatch-panel" aria-labelledby="dispatch-title">
      <div class="dispatch-heading">
        <div>
          <h2 id="dispatch-title"></h2>
          <p id="dispatch-hint"></p>
        </div>
        <div class="passengers">${icon('passenger')}<span id="passengers"></span></div>
      </div>
      <div id="routes" class="routes">
        ${stations.map((name, index) => `<button type="button" class="route route-${name.toLowerCase()}" data-first="${index}"></button>`).join('')}
      </div>
      <button type="button" id="terminal-action" class="primary" hidden></button>
    </section>
    <p id="announcement" class="sr-only" aria-live="polite"></p>
    <footer><button class="text-button" id="help" type="button">${icon('help')}玩法说明</button></footer>
  </main>
  <dialog id="dialog" aria-labelledby="dialog-title">
    <div class="dialog-card">
      <div class="dialog-head">
        <h2 id="dialog-title"></h2>
        <button type="button" class="icon-button" id="close-dialog" aria-label="关闭">${icon('close')}</button>
      </div>
      <div id="dialog-body"></div>
    </div>
  </dialog>
`

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const canvas = byId<HTMLCanvasElement>('board')
const draw = createBoard(canvas)
const vehicleButtons = byId('vehicles')
const dialog = byId<HTMLDialogElement>('dialog')
const dialogBody = byId('dialog-body')
const routes = [...byId('routes').querySelectorAll<HTMLButtonElement>('button')]
const unlockedValue = readLocal('unlocked', 1)
let unlocked = Number.isInteger(unlockedValue) ? Math.max(1, Math.min(levels.length, unlockedValue)) : 1
const saved = readLocal('level', 1)
let level = levels[(saved >= 1 && saved <= unlocked ? saved : 1) - 1] ?? levels[0]
let state = initialState(level)
let history: State[] = []
let selected: string | null = null
let routeFirst: Station | undefined
let status = outcome(level, state)
let muted = readLocal<boolean>('muted', false) === true
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
let reducedMotion = readLocal('reducedMotion', motionPreference.matches) === true
let animation: { dispatch: Dispatch; timeline: ReturnType<typeof animateDispatch>; start: number; sounded: number; frameId: number } | null = null

function announce(message: string) {
  byId('announcement').textContent = message
}

function renderBoard(now = performance.now()) {
  const tutorial = level.id === 1 && history.length === 0 && !animation && (!selected || selected === level.lanes[0][0].id)
  const frame = animation?.timeline.frame(now - animation.start)
  draw(level, state, selected, tutorial, animation?.dispatch, frame, routeFirst)
}

function renderVehicles() {
  const focusedVehicle = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.vehicle : undefined
  vehicleButtons.replaceChildren()
  for (const item of vehiclesOnBoard(level, state)) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.vehicle = item.vehicle.id
    button.dataset.color = item.vehicle.color
    button.className = 'vehicle-hit'
    button.style.left = `${item.x / width * 100}%`
    button.style.top = `${item.y / height * 100}%`
    button.disabled = !!animation || status !== 'playing'
    button.setAttribute('aria-pressed', String(selected === item.vehicle.id))
    button.setAttribute('aria-label', `${palette[item.vehicle.color].name}车，余 ${item.remaining} 座，${item.source === 'transfer' ? '周转位' : `车道 ${item.index + 1}`}${item.blocked ? '，被前车挡住' : ''}`)
    button.addEventListener('click', () => {
      if (!muted) enableAudio()
      if (item.blocked) {
        announce('这辆车被挡住了。请先调度车道最前面的车。')
        byId('dispatch-hint').textContent = '这辆车被挡住了，先发出它前面的车。'
        return
      }
      selected = selected === item.vehicle.id ? null : item.vehicle.id
      routeFirst = undefined
      render()
    })
    vehicleButtons.append(button)
    if (focusedVehicle === item.vehicle.id && !button.disabled) button.focus({ preventScroll: true })
  }
  const queueDescriptions = level.queues.map((queue, index) => {
    const remaining = queue.slice(state.queues[index])
    return `${stations[index]} 站，${remaining.length ? remaining.map(color => palette[color].name).join('、') : '已接完'}`
  })
  byId('board-summary').textContent = queueDescriptions.join('。')
}

function renderRoutes() {
  for (const [index, button] of routes.entries()) {
    const first = index as Station
    const available = selected && preview(level, state, { vehicleId: selected, first })
    let detail = '先选一辆车'
    let result = ''
    if (available && available.ok) {
      const { stops, returnSlot, remaining } = available.dispatch
      detail = stops.length === 1
        ? `${stations[first]} 站接 ${stops[0].count} 人 · 跳过 ${stations[1 - first]}`
        : stops.map(stop => `${stations[stop.station]} 站接 ${stop.count} 人`).join(' · ')
      result = returnSlot === null ? '满座离场' : `回周转位 · 余 ${remaining} 座`
    } else if (available) {
      detail = available.reason
    }
    button.disabled = !available || !available.ok || !!animation || status !== 'playing'
    button.innerHTML = `<span class="route-top"><span class="station-chip">${stations[first]}</span><strong>${stations[first]} 站先</strong></span>
      <span class="route-detail">${detail}</span>${result ? `<span class="route-result">${result}</span>` : ''}`
  }
}

function render() {
  byId('level-number').textContent = `第 ${level.id} 关`
  byId('level-type').textContent = level.id <= 2 ? '新手上路' : level.id <= 5 ? '小城街区' : level.id <= 9 ? '河岸车道' : '末班挑战'
  byId('level-title').textContent = level.title
  byId('progress-count').textContent = `${level.id} / ${levels.length}`
  byId('progress-fill').style.width = `${level.id / levels.length * 100}%`
  byId('passengers').textContent = `剩 ${passengersLeft(level, state)} 人`
  const chosen = vehiclesOnBoard(level, state).find(item => item.vehicle.id === selected)
  byId('dispatch-title').textContent = animation ? '接驳途中' : status === 'won' ? '本站接驳完成' : status === 'blocked' ? '道路拥堵' :
    chosen ? `${palette[chosen.vehicle.color].icon} ${palette[chosen.vehicle.color].name}车 · 余 ${chosen.remaining} 座` : '选择一辆接驳车'
  byId('dispatch-hint').textContent = animation ? '乘客正在上车…' : status === 'won' ? '两座站台的乘客都已离站。' :
    status === 'blocked' ? '试着撤销一步，换条路线。' : chosen ? '查看两条路线，再点击其中一条发车。' : level.tip
  byId<HTMLButtonElement>('undo').disabled = !history.length || !!animation
  byId<HTMLButtonElement>('restart').disabled = !!animation
  byId<HTMLButtonElement>('levels').disabled = !!animation
  byId('routes').hidden = status !== 'playing'
  const terminal = byId<HTMLButtonElement>('terminal-action')
  terminal.hidden = status === 'playing'
  terminal.textContent = status === 'blocked' ? '撤销一步' : level.id < levels.length ? '下一关' : '选择关卡'
  renderSound()
  renderVehicles()
  renderRoutes()
  renderBoard()
}

function begin(id: number) {
  dialog.close()
  level = levels[id - 1]
  state = initialState(level)
  history = []
  selected = null
  routeFirst = undefined
  status = 'playing'
  writeLocal('level', id)
  record('level_start', id)
  render()
}

function undo() {
  if (animation || !history.length) return
  dialog.close()
  state = history.pop()!
  selected = null
  routeFirst = undefined
  status = outcome(level, state)
  record('undo', level.id)
  render()
  announce('已撤销上一趟调度。')
}

function restart() {
  if (animation) return
  record('restart', level.id)
  begin(level.id)
}

function finish(dispatch: Dispatch) {
  if (animation) cancelAnimationFrame(animation.frameId)
  history.push(state)
  state = dispatch.state
  animation = null
  selected = null
  routeFirst = undefined
  status = outcome(level, state)
  const pickedUp = dispatch.stops.reduce((sum, stop) => sum + stop.count, 0)
  record('dispatch', level.id, { ...dispatch.move, pickedUp, remaining: dispatch.remaining })
  if (status === 'won') {
    unlocked = Math.max(unlocked, Math.min(levels.length, level.id + 1))
    writeLocal('unlocked', unlocked)
    record('level_complete', level.id, { moves: history.length })
  } else if (status === 'blocked') {
    record('blocked', level.id)
  }
  render()
  announce(`${pickedUp ? `接走 ${pickedUp} 人` : '本次空车让道'}，${dispatch.remaining ? `车辆回到周转位，剩 ${dispatch.remaining} 座` : '车辆满座离场'}。`)
  if (status !== 'playing') showResult()
}

function tick(now: number) {
  if (!animation) return
  const { dispatch, start, timeline } = animation
  const elapsed = now - start
  while (animation.sounded < timeline.sounds.length && timeline.sounds[animation.sounded].at <= elapsed) {
    const cue = timeline.sounds[animation.sounded++]
    if (elapsed - cue.at < 110) sound(cue.type, muted)
  }
  if (elapsed >= timeline.duration) {
    finish(dispatch)
    return
  }
  renderBoard(now)
  animation.frameId = requestAnimationFrame(tick)
}

function send(first: Station) {
  if (!selected || animation || status !== 'playing') return
  const result = preview(level, state, { vehicleId: selected, first })
  if (!result.ok) return
  if (!muted) enableAudio()
  const origin = vehiclesOnBoard(level, state).find(item => item.vehicle.id === selected)!
  const timeline = animateDispatch(level, result.dispatch, origin)
  if (reducedMotion) {
    if (timeline.sounds.some(cue => cue.type === 'board')) sound('board', muted)
    if (result.dispatch.returnSlot === null) sound('depart', muted)
    finish(result.dispatch)
    return
  }
  animation = { dispatch: result.dispatch, timeline, start: performance.now(), sounded: 0, frameId: 0 }
  render()
  animation.frameId = requestAnimationFrame(tick)
}

function openDialog(title: string, html: string) {
  byId('dialog-title').textContent = title
  dialogBody.innerHTML = html
  if (!dialog.open) dialog.showModal()
}

function showLevels() {
  openDialog('选择关卡', `<div class="level-grid">${levels.map(item => `
    <button type="button" data-level="${item.id}" ${item.id > unlocked ? 'disabled' : ''} ${item.id === level.id ? 'aria-current="true"' : ''}>
      <strong>${String(item.id).padStart(2, '0')}</strong><span>${item.title}</span><small>${item.id > unlocked ? '未解锁' : item.id === level.id ? '当前' : item.id < unlocked ? '已解锁' : '可游玩'}</small>
    </button>`).join('')}</div>`)
  dialogBody.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(button => {
    button.addEventListener('click', () => {
      const id = Number(button.dataset.level)
      if (level.id === id && status === 'playing') dialog.close()
      else begin(id)
    })
  })
}

function setMuted(value: boolean) {
  muted = value
  writeLocal('muted', muted)
  if (!muted) enableAudio()
  renderSound()
}

function renderSound() {
  const soundButton = byId('sound')
  soundButton.innerHTML = icon(muted ? 'muted' : 'volume')
  soundButton.setAttribute('aria-label', muted ? '打开音效' : '静音')
  soundButton.setAttribute('aria-pressed', String(muted))
}

function showSettings() {
  openDialog('游戏设置', `
    <label class="setting"><span>音效</span><input id="setting-sound" type="checkbox" ${muted ? '' : 'checked'}></label>
    <label class="setting"><span>减少动效</span><input id="setting-motion" type="checkbox" ${reducedMotion ? 'checked' : ''}></label>
    <button type="button" id="export" class="secondary">导出本地试玩记录</button>
  `)
  byId<HTMLInputElement>('setting-sound').onchange = event => setMuted(!(event.target as HTMLInputElement).checked)
  byId<HTMLInputElement>('setting-motion').onchange = event => {
    reducedMotion = (event.target as HTMLInputElement).checked
    writeLocal('reducedMotion', reducedMotion)
  }
  byId('export').onclick = exportEvents
}

function showResult() {
  if (status === 'blocked') {
    openDialog('道路拥堵', `<p>还有乘客在等车，但目前没有可发出的路线。可以撤销一步再试。</p>
      <div class="dialog-actions"><button type="button" id="result-undo" class="primary">撤销一步</button><button type="button" id="result-restart" class="secondary">重新开始</button></div>`)
    byId('result-undo').onclick = undo
    byId('result-restart').onclick = restart
    return
  }
  openDialog(level.id === levels.length ? '全线通关' : '顺利过关', `<p>两站的乘客全部接走，所有接驳车都满座离场。你用了 ${history.length} 趟调度。</p>
    <div class="dialog-actions">${level.id < levels.length ? '<button type="button" id="next" class="primary">下一关</button>' : ''}
    <button type="button" id="result-levels" class="secondary">选择关卡</button></div>`)
  if (level.id < levels.length) byId('next').onclick = () => begin(level.id + 1)
  byId('result-levels').onclick = showLevels
}

for (const [index, button] of routes.entries()) {
  button.addEventListener('click', () => send(index as Station))
  const show = () => { if (!button.disabled) { routeFirst = index as Station; renderBoard() } }
  const hide = () => { routeFirst = undefined; renderBoard() }
  button.addEventListener('pointerenter', show)
  button.addEventListener('pointerleave', hide)
  button.addEventListener('focus', show)
  button.addEventListener('blur', hide)
}

byId('terminal-action').onclick = () => {
  if (status === 'blocked') undo()
  else if (status === 'won') {
    if (level.id < levels.length) begin(level.id + 1)
    else showLevels()
  }
}
byId('undo').onclick = undo
byId('restart').onclick = restart
byId('levels').onclick = showLevels
byId('sound').onclick = () => setMuted(!muted)
byId('settings').onclick = showSettings
byId('help').onclick = () => openDialog('玩法说明', `<ol class="help-list">
  <li>选车库每列最前面的车，或停在周转位里的车。</li>
  <li>选择 A 站先或 B 站先。只接队首连续同色的乘客。首站接满就离场。</li>
  <li>没坐满就回周转位。周转位满时，只有能接满的车库车可以发车。周转位里的车每趟至少要接一位新乘客。</li>
  <li>把两队乘客全部接走，让所有车满载离场。遇到拥堵，可以撤销或重开。</li>
</ol>`)
byId('close-dialog').onclick = () => dialog.close()
new ResizeObserver(() => renderBoard()).observe(canvas)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && animation && performance.now() - animation.start >= animation.timeline.duration) {
    finish(animation.dispatch)
  }
})

begin(level.id)
