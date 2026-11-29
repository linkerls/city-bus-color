const musicUrl = new URL('./assets/harbor-loop.mp3', import.meta.url).href
const musicVolume = .52
type Cue = 'dispatch' | 'board' | 'depart' | 'blocked'
type Preferences = { muted: boolean; music: boolean; effects: boolean }
type MusicPlaying = { source: AudioBufferSourceNode; fade: GainNode; started: number }

let preferences: Preferences = { muted: false, music: true, effects: true }
let mixer: ReturnType<typeof createMixer> | undefined
let playing: MusicPlaying | undefined
let soundtrack: AudioBuffer | undefined
let loadingMusic: Promise<void> | undefined
let position = 0

function createMixer() {
  const context = new AudioContext()
  const music = context.createGain()
  const effects = context.createGain()
  music.gain.value = musicVolume
  effects.gain.value = .77
  music.connect(context.destination)
  effects.connect(context.destination)
  const noise = context.createBuffer(1, Math.round(context.sampleRate * .38), context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1
  return { context, music, effects, noise, resuming: undefined as Promise<void> | undefined }
}

function syncMusic() {
  const active = mixer
  if (!active) return
  const { context, music } = active
  const enabled = preferences.music && !preferences.muted && !document.hidden
  if (!enabled) {
    if (playing) {
      const { source, fade, started } = playing
      playing = undefined
      const now = context.currentTime
      position = (position + now - started) % source.buffer!.duration
      fade.gain.setTargetAtTime(0, now, .012)
      source.stop(now + .044)
    }
    return
  }
  if (context.state !== 'running' || playing) return
  if (!soundtrack) {
    loadingMusic ??= fetch(musicUrl)
      .then(response => {
        if (!response.ok) throw new Error('Background music unavailable')
        return response.arrayBuffer()
      })
      .then(bytes => context.decodeAudioData(bytes))
      .then(buffer => {
        soundtrack = buffer
        syncMusic()
      })
      .catch(() => {})
      .finally(() => { loadingMusic = undefined })
    return
  }
  const now = context.currentTime
  const source = context.createBufferSource()
  const fade = context.createGain()
  source.buffer = soundtrack
  source.loop = true
  fade.gain.setValueAtTime(0, now)
  fade.gain.setTargetAtTime(1, now, .09)
  source.connect(fade).connect(music)
  source.onended = () => { source.disconnect(); fade.disconnect() }
  source.start(now, position)
  playing = { source, fade, started: now }
}

function syncMixer() {
  if (!mixer) return
  const { context, effects } = mixer
  const level = preferences.effects && !preferences.muted && !document.hidden ? .77 : 0
  effects.gain.setTargetAtTime(level, context.currentTime, .012)
  syncMusic()
}

export function setAudioPreferences(value: Preferences) {
  preferences = value
  syncMixer()
}

function resume(active: NonNullable<typeof mixer>) {
  if (active.context.state === 'running') {
    syncMusic()
    return
  }
  active.resuming ??= active.context.resume()
    .then(syncMusic)
    .catch(() => {})
    .finally(() => { active.resuming = undefined })
}

export function unlockAudio() {
  if (preferences.muted || (!preferences.music && !preferences.effects) || document.hidden) return
  try {
    mixer ??= createMixer()
    syncMixer()
    resume(mixer)
  } catch {
    // Keep the game playable when the browser or device has no audio support.
  }
}

document.addEventListener('visibilitychange', () => {
  syncMixer()
  if (mixer && !document.hidden && !preferences.muted && (preferences.music || preferences.effects)) resume(mixer)
})

function envelope(gain: AudioParam, start: number, length: number, loudness: number, attack = .009) {
  gain.setValueAtTime(.0001, start)
  gain.exponentialRampToValueAtTime(loudness, start + attack)
  gain.exponentialRampToValueAtTime(.0001, start + length)
}

function voice(
  active: NonNullable<typeof mixer>, start: number, type: OscillatorType,
  from: number, to: number, length: number, loudness: number,
) {
  const { context, effects } = active
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(from, start)
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length)
  envelope(gain.gain, start, length, loudness)
  oscillator.connect(gain).connect(effects)
  oscillator.start(start)
  oscillator.stop(start + length + .01)
}

function air(active: NonNullable<typeof mixer>, start: number, from: number, to: number, length: number, loudness: number) {
  const { context, effects, noise } = active
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()
  source.buffer = noise
  filter.type = 'bandpass'
  filter.Q.value = .82
  filter.frequency.setValueAtTime(from, start)
  filter.frequency.exponentialRampToValueAtTime(to, start + length)
  envelope(gain.gain, start, length, loudness, .019)
  source.connect(filter).connect(gain).connect(effects)
  source.start(start)
  source.stop(start + length + .01)
}

function duckMusic(active: NonNullable<typeof mixer>, now: number, length: number) {
  const gain = active.music.gain
  gain.cancelScheduledValues(now)
  gain.setTargetAtTime(musicVolume * .64, now, .024)
  gain.setTargetAtTime(musicVolume, now + length, .12)
}

function playCue(active: NonNullable<typeof mixer>, cue: Cue, count: number) {
  const now = active.context.currentTime + .006
  if (cue === 'dispatch') {
    duckMusic(active, now, .16)
    voice(active, now, 'triangle', 112, 248, .26, .24)
    voice(active, now + .045, 'sine', 240, 485, .18, .07)
    air(active, now, 360, 1800, .22, .16)
  } else if (cue === 'board') {
    const note = [587, 659, 698, 784, 880, 988, 1047, 1175][Math.min(count, 8) - 1]
    voice(active, now, 'sine', note * 1.13, note, .083, .22)
    voice(active, now, 'triangle', note * 2, note * 1.91, .052, .039)
  } else if (cue === 'depart') {
    duckMusic(active, now, .25)
    const notes = count > 1 ? [659, 784, 1047, 1319] : [523, 659, 784, 1047]
    notes.forEach((note, index) => voice(active, now + index * .049, 'triangle', note, note, .17, .13))
    voice(active, now + .07, 'sine', 280, 95, .23, .11)
    air(active, now + .08, 2500, 520, .27, .17)
  } else {
    voice(active, now, 'triangle', 144, 92, .10, .17)
    voice(active, now + .08, 'sine', 107, 73, .13, .15)
  }
}

export function sound(cue: Cue, count = 1) {
  if (!mixer || !preferences.effects || preferences.muted || document.hidden) return
  const active = mixer
  if (active.context.state === 'running') {
    playCue(active, cue, count)
    return
  }
  const requested = performance.now()
  void active.resuming?.then(() => {
    if (active.context.state === 'running' && preferences.effects && !preferences.muted &&
        !document.hidden && performance.now() - requested < 220) playCue(active, cue, count)
  })
}
