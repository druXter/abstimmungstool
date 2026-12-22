'use client'

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { LiveView } from '../lib/live'

/**
 * Musik und Töne der Leinwand (README „Live-Runden“, Ton): im Browser mit Web Audio erzeugt, ohne Dateien und ohne
 * fremde Aufnahmen. Aus, bis jemand auf „Ton an“ klickt - sonst spielten Leinwand und Bildschirm gleichzeitig los.
 */

const STORAGE_KEY = 'live-ton'
/** In den letzten Sekunden tickt der Countdown. */
const TICK_SECONDS = 5

const NOTE = (semitonesFromA4: number) => 440 * 2 ** (semitonesFromA4 / 12)
/** Lobby-Musik: vier Akkorde (C, am, F, G) als Achtel-Arpeggio, je Takt acht Noten; Halbtöne ab a'. */
const CHORDS = [
  { bass: -33, notes: [-9, -5, -2, 3] },
  { bass: -36, notes: [-12, -9, -5, 0] },
  { bass: -40, notes: [-16, -12, -9, -4] },
  { bass: -38, notes: [-14, -10, -7, -2] }
]
const PATTERN = [0, 1, 2, 3, 2, 1, 2, 1]
const STEP = 60 / 104 / 2

class LiveSound {
  readonly ctx = new AudioContext()
  private readonly out = this.ctx.createGain()
  private music: { gain: GainNode; timer: ReturnType<typeof setInterval> } | null = null

  constructor() {
    this.out.gain.value = 0.5
    this.out.connect(this.ctx.destination)
  }

  private tone(frequency: number, at: number, length: number, volume: number, type: OscillatorType = 'triangle', target: AudioNode = this.out) {
    const oscillator = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    oscillator.type = type
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    oscillator.connect(gain).connect(target)
    oscillator.start(at)
    oscillator.stop(at + length + 0.02)
  }

  startMusic() {
    if (this.music) return
    const gain = this.ctx.createGain()
    gain.gain.value = 0.35
    gain.connect(this.out)
    let step = 0
    let at = this.ctx.currentTime + 0.1
    // Zwei Sekunden im Voraus planen: Timer in Hintergrund-Tabs laufen nur einmal pro Sekunde.
    const plan = () => {
      if (at < this.ctx.currentTime) at = this.ctx.currentTime + 0.1
      for (; at < this.ctx.currentTime + 2; at += STEP, step++) {
        const chord = CHORDS[Math.floor(step / PATTERN.length) % CHORDS.length]
        const beat = step % PATTERN.length
        this.tone(NOTE(chord.notes[PATTERN[beat]]), at, STEP * 1.8, 0.4, 'triangle', gain)
        if (beat % 4 === 0) this.tone(NOTE(chord.bass), at, STEP * 3.5, 0.6, 'sine', gain)
      }
    }
    plan()
    this.music = { gain, timer: setInterval(plan, 300) }
  }

  stopMusic() {
    if (!this.music) return
    const { gain, timer } = this.music
    this.music = null
    clearInterval(timer)
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15)
    setTimeout(() => gain.disconnect(), 1500)
  }

  /** Letzte Sekunden: die allerletzte höher. */
  tick(remaining: number) {
    this.tone(remaining === 1 ? NOTE(12) : NOTE(0), this.ctx.currentTime, 0.12, 0.5, 'square')
  }

  question() {
    const now = this.ctx.currentTime
    ;[-9, -2].forEach((n, i) => this.tone(NOTE(n), now + i * 0.12, 0.35, 0.6))
  }

  reveal() {
    const now = this.ctx.currentTime
    ;[-9, -5, -2, 3].forEach((n, i) => this.tone(NOTE(n), now + i * 0.06, 0.9, 0.45))
  }

  fanfare() {
    const now = this.ctx.currentTime
    ;[-9, -9, -9, -5].forEach((n, i) => this.tone(NOTE(n), now + i * 0.16, 0.3, 0.6))
    ;[-9, -5, -2, 3, 7].forEach(n => this.tone(NOTE(n), now + 0.72, 2, 0.35))
  }
}

function remembered(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'an'
  } catch {
    return false
  }
}

function remember(on: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'an' : 'aus')
  } catch {
    // Privates Fenster ohne Speicher: gilt dann nur bis zum Neuladen.
  }
}

/**
 * Ton zur Ansicht der Leinwand: Musik in der Lobby, Ticken in den letzten Sekunden, ein Klang zu Frage, Auflösung und
 * Ergebnis. `on` heißt, dass wirklich etwas zu hören ist: Browser erlauben Ton erst nach einem Klick - war er zuletzt
 * an, reicht nach dem Neuladen ein Klick irgendwohin. `phase` null = nichts mehr anzuzeigen, also Ruhe.
 */
export function useLiveSound(phase: LiveView['phase'] | null, index: number, remaining: number | null, button: RefObject<HTMLButtonElement | null>) {
  const [on, setOn] = useState(false)
  const sound = useRef<LiveSound | null>(null)

  const start = useCallback(() => {
    if (typeof AudioContext === 'undefined') return
    if (!sound.current) {
      const { ctx } = (sound.current = new LiveSound())
      ctx.onstatechange = () => setOn(ctx.state === 'running')
    }
    sound.current.ctx.resume().catch(() => {})
  }, [])

  const toggle = () => {
    remember(!on)
    if (on) sound.current?.ctx.suspend().catch(() => {})
    else start()
  }

  useEffect(() => {
    const events = ['pointerdown', 'keydown'] as const
    const first = (event: Event) => {
      // Der Knopf selbst schaltet über toggle - sonst ginge der Ton an und mit demselben Klick wieder aus.
      if (button.current?.contains(event.target as Node)) return
      events.forEach(name => document.removeEventListener(name, first))
      if (remembered()) start()
    }
    if (remembered()) {
      start()
      events.forEach(name => document.addEventListener(name, first))
    }
    return () => {
      events.forEach(name => document.removeEventListener(name, first))
      const old = sound.current
      sound.current = null
      if (old) {
        old.ctx.onstatechange = null
        old.stopMusic()
        old.ctx.close().catch(() => {})
      }
    }
  }, [button, start])

  useEffect(() => {
    if (!on || phase !== 'LOBBY') return
    sound.current?.startMusic()
    return () => sound.current?.stopMusic()
  }, [on, phase])

  useEffect(() => {
    if (on && phase === 'QUESTION' && remaining !== null && remaining > 0 && remaining <= TICK_SECONDS) sound.current?.tick(remaining)
  }, [on, phase, index, remaining])

  // Nur beim Wechsel, nicht beim Öffnen der Seite oder beim Einschalten.
  const last = useRef(`${phase}:${index}`)
  useEffect(() => {
    const now = `${phase}:${index}`
    if (last.current === now) return
    last.current = now
    if (!on) return
    if (phase === 'QUESTION') sound.current?.question()
    if (phase === 'REVEAL') sound.current?.reveal()
    if (phase === 'FINISHED') sound.current?.fanfare()
  }, [on, phase, index])

  return { on, toggle }
}
