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
