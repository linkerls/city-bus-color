const prefix = 'city-bus-color/v1/'

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(prefix + key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value))
  } catch {
    // Keep the current session playable when storage is unavailable.
  }
}

type RecordedEvent = { type: string; level: number; at: string; detail?: object }
const events = readLocal<RecordedEvent[]>('arcade-events', [])

export function record(type: string, level: number, detail?: object) {
  events.push({ type, level, at: new Date().toISOString(), detail })
  if (events.length > 1000) events.shift()
  writeLocal('arcade-events', events)
}

export function exportEvents() {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 2, events }, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'city-bus-color-playtest.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

let audio: AudioContext | undefined

export function enableAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended' || audio.state === 'interrupted') void audio.resume().catch(() => {})
  } catch {
    // Audio is optional on browsers without Web Audio support.
  }
}

export function sound(type: 'board' | 'depart' | 'tap' | 'blocked', muted: boolean) {
  if (muted || audio?.state !== 'running' || document.hidden) return
  const now = audio.currentTime
  const notes = {
    board: [750],
    depart: [523, 659, 880],
    tap: [330, 465],
    blocked: [175, 130],
  }[type]
  notes.forEach((frequency, index) => {
    if (!audio) return
    const start = now + index * 0.044
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.type = type === 'blocked' ? 'triangle' : 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.13, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12)
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.14)
  })
}
