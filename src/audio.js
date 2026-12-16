// Vesperfall uses a 6/8 processional in D minor. Each part follows the same
// clock so the ostinato and choir can enter without restarting the music.
const harmony = [
  // bass, open voicing, melody fragments (MIDI notes)
  [38, 57, 62, 65, [76, 74, 69]], [38, 57, 60, 65, [72, 69]],
  [34, 53, 62, 69, [69, 65]],     [34, 53, 60, 65, [65, 62, 60]],
  [41, 53, 60, 69, [72, 77]],     [36, 55, 60, 64, [76, 72]],
  [31, 50, 58, 65, [74, 70, 69]], [33, 52, 61, 67, [67, 64, 61]],
  [38, 53, 57, 64, [62, 69]],     [36, 55, 60, 64, [67, 64, 60]],
  [34, 53, 58, 62, [65, 69, 70]], [31, 53, 58, 62, [74, 69]],
  [29, 48, 57, 64, [72, 69, 65]], [28, 55, 58, 62, [67, 70]],
  [33, 52, 57, 62, [69, 74, 76]], [33, 52, 57, 61, [73, 69]],
]
const hz = note => 440 * 2 ** ((note - 69) / 12)
const rand = (low, high) => low + Math.random() * (high - low)

export function makeAudio() {
  let ctx, noise, strings, choir, music, fx, master
  let muted = false, scene = 'calm', next = 0, tick = 0
  const last = new Map()

  function gain(destination, level = 1) {
    const node = ctx.createGain()
    node.gain.value = level
    node.connect(destination)
    return node
  }

  function pan(destination, position) {
    if (!position || !ctx.createStereoPanner) return destination
    const node = ctx.createStereoPanner()
    node.pan.value = position
    node.connect(destination)
    return node
  }

  // All one-shot sources stop themselves, including those with long tails.
  function voice(source, output, t, volume, length, attack, position, bus) {
    const amp = gain(pan(bus, position), 0)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(volume, t + attack)
    if (attack > 0.15) {
      amp.gain.linearRampToValueAtTime(volume * 0.66, t + length * 0.65)
      amp.gain.linearRampToValueAtTime(0, t + length)
    } else {
      amp.gain.exponentialRampToValueAtTime(0.0001, t + length)
    }
    output.connect(amp)
    source.start(t)
    source.stop(t + length + 0.01)
  }

  function tone(t, pitch, volume, length, attack = 0.005, wave = 'sine', position = 0, bus = fx, end = pitch) {
    const osc = ctx.createOscillator()
    if (typeof wave === 'string') osc.type = wave
    else osc.setPeriodicWave(wave)
    osc.frequency.setValueAtTime(pitch, t)
    if (end !== pitch) osc.frequency.exponentialRampToValueAtTime(end, t + length * 0.48)
    voice(osc, osc, t, volume, length, attack, position, bus)
  }

  function air(t, pitch, end, volume, length, attack = 0.004, position = 0, bus = fx) {
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.playbackRate.value = rand(0.84, 1.13)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.9
    filter.frequency.setValueAtTime(pitch, t)
    filter.frequency.exponentialRampToValueAtTime(end, t + length * 0.65)
    source.connect(filter)
    voice(source, filter, t, volume, length, attack, position, bus)
  }

  function bell(t, pitch, volume, length, position = 0, bus = fx) {
    tone(t, pitch, volume, length, 0.009, 'sine', position, bus)
    tone(t, pitch * 2.012, volume * 0.33, length * 0.69, 0.007, 'sine', position, bus)
    tone(t, pitch * 2.73, volume * 0.16, length * 0.42, 0.005, 'sine', position, bus)
  }

  function drum(t, volume, pitch, bus = fx) {
    tone(t, pitch * 2.5, volume, 0.76, 0.004, strings, 0, bus, pitch * 0.73)
    air(t, 360, 75, volume * 2.4, 0.45, 0.005, 0, bus)
  }

  // Slow independent filter and level modulation keeps the wind evolving.
  function wind(pitch, speed, side, volume) {
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    source.playbackRate.value = 1 + side * 0.15
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = pitch
    filter.Q.value = 1.4
    const amp = gain(pan(music, side), volume)
    source.connect(filter).connect(amp)
    for (const [target, rate, depth] of [
      [filter.frequency, speed, pitch * 0.36],
      [amp.gain, speed * 1.63, volume * 0.7],
    ]) {
      const lfo = ctx.createOscillator()
      lfo.frequency.value = rate
      lfo.connect(gain(target, depth))
      lfo.start()
    }
    source.start()
  }

  const pulse = 0.47
  function score(t) {
    const beat = tick % 6, bar = Math.floor(tick / 6)
    const [bass, a, b, c, melody] = harmony[bar % harmony.length]
    const battle = scene !== 'calm', boss = scene === 'boss'
    if (!beat) {
      tone(t, hz(bass), 0.068, 4.1, 0.57, strings, 0, music)
      for (const [i, note] of [a, b, c].entries()) {
        const pitch = hz(note)
        tone(t + i * 0.067, pitch, 0.031, 4.2, 1.11, choir, (i - 1) * 0.49, music, pitch * rand(0.993, 1.007))
        if (boss) tone(t + i * 0.04, pitch * 2, 0.024, 3.95, 0.57, choir, (1 - i) * 0.39, music)
      }
      if (bar % 4 === 0) bell(t + 0.07, hz(bass + 12), 0.053, 6.3, -0.35, music)
      if (bar % 4 === 0 || Math.random() < 0.47) {
        melody.forEach((note, i) => {
          const offset = [0.5, 2, 4][i] * pulse
          bell(t + offset, hz(note), 0.024, 3.3, 0.32, music)
          tone(t + offset + pulse * 1.5, hz(note), 0.009, 2.2, 0.055, 'sine', -0.43, music)
        })
      }
    }
    if (battle) {
      if (beat === 0 || beat === 3 || (boss && beat === 5)) {
        drum(t, beat ? 0.056 : 0.106, hz(bass) * 0.82, music)
      }
      const pitch = hz([bass, a, b, bass + 12, c, a][beat])
      tone(t, pitch, 0.057, 0.88, 0.055, strings, -0.22, music)
      if (boss || beat === 2 || beat === 5) {
        tone(t + pulse / 2, pitch * 2, 0.026, 0.53, 0.026, strings, 0.37, music)
      }
    }
  }

  function schedule() {
    if (muted || document.hidden || ctx.state !== 'running') return
    // Skip any missed time when a throttled tab resumes.
    next = Math.max(next, ctx.currentTime + 0.018)
    while (next < ctx.currentTime + 0.39) {
      score(next)
      next += pulse
      tick++
    }
  }

  function volume() {
    if (!master) return
    master.gain.setTargetAtTime(muted || document.hidden ? 0 : 0.78, ctx.currentTime, 0.028)
  }

  function setup() {
    master = gain(ctx.destination, 0)
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.knee.value = 9
    limiter.ratio.value = 5
    limiter.attack.value = 0.004
    limiter.release.value = 0.2
    limiter.connect(master)
    fx = gain(limiter)
    music = gain(limiter, 0.8)
    const makeWave = partials => ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials))
    strings = makeWave([0, 1, 0.51, 0.21, 0.12, 0.078, 0.049, 0.02])
    choir = makeWave([0, 1, 0.23, 0.51, 0.12, 0.06, 0.03, 0.07])
    noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = rand(-1, 1)

    // Shared stereo chapel response with a short pre-delay and dark tail.
    const impulse = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel)
      let previous = 0
      for (let i = Math.floor(ctx.sampleRate * 0.039); i < data.length; i++) {
        previous = 0.64 * previous + rand(-0.36, 0.36)
        data[i] = previous * (1 - i / data.length) ** 3
      }
    }
    const hall = ctx.createConvolver()
    hall.buffer = impulse
    hall.connect(limiter)
    music.connect(gain(hall, 0.45))
    fx.connect(gain(hall, 0.23))
    wind(240, 0.071, -0.54, 0.22)
    wind(710, 0.099, 0.68, 0.075)
    document.addEventListener('visibilitychange', volume)
    volume()
    schedule()
    window.setInterval(schedule, 150)
  }

  function start() {
    if (!ctx) {
      const Context = window.AudioContext || window.webkitAudioContext
      if (!Context) return
      // Audio can be unavailable in a restricted browser or on a busy device.
      try { ctx = new Context() } catch { return }
      setup()
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {})
  }

  function play(name) {
    if (!ctx || muted || document.hidden) return
    const t = ctx.currentTime
    // Cap simultaneous impacts and UI repeats without cutting off their tails.
    if (t - last.get(name) < (name === 'step' ? 0.21 : name === 'fear' ? 1.6 : 0.075)) return
    last.set(name, t)
    const v = rand(0.92, 1.07), side = rand(-0.24, 0.24)
    const arpeggio = (notes, interval, amp, length) => {
      notes.forEach((n, i) => bell(t + i * interval, hz(n), amp, length, side * (i % 2 ? -1 : 1)))
    }
    switch (name) {
      case 'step':
        air(t, 390 * v, 130, 0.32, 0.18)
        air(t + 0.026, 3900 * v, 940, 0.055, 0.19, 0.013, side)
        tone(t + 0.009, 125 * v, 0.064, 0.17, 0.003, strings, 0, fx, 65)
        break
      case 'strike':
        air(t, 380, 3400 * v, 0.51, 0.36, 0.092, -0.3)
        air(t + 0.071, 1850, 270, 0.36, 0.29, 0.032, 0.31)
        bell(t + 0.112, 770 * v, 0.053, 0.67, 0.22)
        break
      case 'hammer':
        drum(t, 0.31, 65 * v)
        air(t, 1800, 160, 0.48, 0.59, 0.009, side)
        bell(t + 0.015, 245 * v, 0.113, 1.43, -0.27)
        break
      case 'impact':
        air(t, 1260 * v, 330, 0.55, 0.28)
        tone(t, 220 * v, 0.184, 0.35, 0.003, strings, side, fx, 59)
        bell(t + 0.017, 1100 * v, 0.044, 0.32, side)
        break
      case 'hurt':
        drum(t, 0.27, 75)
        air(t, 840, 90, 0.64, 0.53)
        tone(t, 184 * v, 0.128, 0.52, 0.045, choir, side, fx, 92)
        break
      case 'ward':
        air(t, 900, 210, 0.41, 0.82, 0.123)
        arpeggio([50, 57, 62, 76], 0.078, 0.089, 2.1)
        break
      case 'nova':
        air(t, 190, 2800, 0.54, 0.67, 0.145)
        drum(t + 0.15, 0.31, 64)
        arpeggio([62, 69, 74, 77, 81], 0.044, 0.073, 2.35)
        break
      case 'dash':
        air(t, 320, 2500, 0.43, 0.44, 0.08, -0.42)
        air(t + 0.049, 1700, 120, 0.35, 0.46, 0.083, 0.42)
        break
      case 'heal':
        air(t, 480, 2200, 0.18, 0.68, 0.142)
        arpeggio([69, 74, 81], 0.089, 0.066, 1.56)
        break
      case 'change':
        air(t, 1600, 780, 0.12, 0.45, 0.063)
        arpeggio([62, 65, 69], 0.17, 0.06, 1.87)
        break
      case 'fear':
        for (const offset of [0, 0.78]) {
          drum(t + offset, 0.21, 56)
          drum(t + offset + 0.18, 0.15, 69)
        }
        tone(t, 233, 0.046, 2.05, 0.55, choir, -0.15, fx, 188)
        break
      case 'chime': arpeggio([74, 81], 0.122, 0.067, 1.52); break
      case 'loot': arpeggio([81, 86, 93], 0.049, 0.048, 0.68); break
      case 'seal':
        drum(t, 0.2, 79)
        arpeggio([38, 50, 57, 65, 69, 74], 0.13, 0.095, 3.2)
        break
      case 'death':
        drum(t, 0.29, 52)
        arpeggio([57, 53, 49, 38], 0.28, 0.1, 4.9)
        break
      case 'victory':
        arpeggio([50, 57, 62, 66, 69, 74, 81], 0.19, 0.088, 4.3)
        break
      case 'ui':
        air(t, 1800, 450, 0.15, 0.14)
        bell(t, 588 * v, 0.036, 0.31)
        break
    }
  }

  return {
    start, play,
    mute(value) { muted = value; volume() },
    mood(value) { scene = value },
  }
}
