'use client'

import { BoardClock, useWakeLock } from 'suite-kit/ui'

/**
 * Uhr der Tafel (BoardClock aus suite-kit/ui, wie Zeitplan- und Ticker-Tafel) - dazu bleibt der Bildschirm an (Screen
 * Wake Lock, wo der Browser es kann), damit Beamer und Saal-Bildschirm nicht nach ein paar Minuten schwarz werden.
 */
export default function Clock({ timezone }: { timezone?: string }) {
  useWakeLock()
  return <BoardClock timezone={timezone} className="shrink-0 text-[clamp(1.75rem,4vw,4.5rem)] font-bold tabular-nums leading-none" />
}
