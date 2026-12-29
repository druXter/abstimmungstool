import type { EstimateStats, RankingRow, WordCount } from '../lib/live'
import { ANSWER_STYLES, AnswerShape } from './shapes'

/**
 * Anzeige-Bausteine für Leinwand, Handy und Verwaltungsseite (dunkler oder heller Hintergrund
 * über `tone`). Reine Darstellung - die Zahlen kommen fertig aus app/lib/live.ts.
 */

const WORD_COLORS = ['text-red-400', 'text-blue-400', 'text-amber-300', 'text-green-400', 'text-purple-400', 'text-teal-300']
const WORD_COLORS_LIGHT = ['text-red-700 dark:text-red-300', 'text-blue-700 dark:text-blue-300', 'text-amber-700 dark:text-amber-300', 'text-green-700 dark:text-green-300', 'text-purple-700 dark:text-purple-300', 'text-teal-700 dark:text-teal-300']

export function formatDe(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 2 })
}

/** "1 Punkt", "7 Punkte" - im Minigolf kommen kleine Zahlen vor. */
export function points(score: number): string {
  return `${score} Punkt${score === 1 ? '' : 'e'}`
}

/**
 * Wortwolke: Schriftgröße nach Häufigkeit (zwischen `min` und `max` rem). `onPick` macht die Wörter
 * anklickbar (Leinwand: ausblenden).
 */
export function WordCloud({
  words,
  max = 4.5,
  min = 1,
  tone = 'dark',
  onPick
}: {
  words: WordCount[]
  max?: number
  min?: number
  tone?: 'dark' | 'light'
  onPick?: (word: WordCount) => void
}) {
  if (words.length === 0) return <p className={tone === 'dark' ? 'text-gray-400' : 'text-gray-500 dark:text-gray-400'}>Noch keine Beiträge.</p>
  const top = Math.max(...words.map(w => w.count))
  const colors = tone === 'dark' ? WORD_COLORS : WORD_COLORS_LIGHT
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2" aria-label="Wortwolke">
      {words.map((w, i) => {
        const size = min + (max - min) * (top === 1 ? 0.5 : (w.count - 1) / (top - 1))
        const content = <span>{w.text}<span className="sr-only"> ({w.count})</span></span>
        return (
          <li key={w.key} className={`${colors[i % colors.length]} font-bold leading-tight`} style={{ fontSize: `${size}rem` }} title={`${w.count}×`}>
            {onPick ? (
              <button type="button" onClick={() => onPick(w)} className="hover:line-through">{content}</button>
            ) : content}
          </li>
        )
      })}
    </ul>
  )
}

/** Kennzahlen einer Schätzfrage (oder der Schätzungen im Minigolf) in einer Zeile. */
export function EstimateSummary({ stats, unit }: { stats: EstimateStats | null; unit: string | null }) {
  if (!stats) return <span>Keine Schätzungen.</span>
  const u = unit ? ` ${unit}` : ''
  return (
    <span>
      {stats.count} Schätzung{stats.count === 1 ? '' : 'en'} · Median {formatDe(stats.median)}{u} · Durchschnitt {formatDe(stats.mean)}{u} ·
      von {formatDe(stats.min)} bis {formatDe(stats.max)}{u}
    </span>
  )
}

/** Zahlenstrahl der Schätzungen mit dem richtigen Wert als Markierung (Leinwand). */
export function EstimateLine({ values, target, unit }: { values: number[]; target: number | null; unit: string | null }) {
  const all = target !== null ? [...values, target] : values
  if (all.length === 0) return null
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  const pos = (v: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100)
  return (
    <div className="relative h-24 mx-4" aria-label="Verteilung der Schätzungen">
      <div className="absolute top-12 left-0 right-0 h-1 bg-white/30 rounded" />
      {values.map((v, i) => (
        <span key={i} className="absolute top-10 w-3 h-3 -ml-1.5 rounded-full bg-amber-300/80" style={{ left: `${pos(v)}%`, top: `${2.25 + (i % 3) * 0.35}rem` }} />
      ))}
      {target !== null && (
        <div className="absolute top-0 -ml-px h-20 w-0.5 bg-green-400" style={{ left: `${pos(target)}%` }}>
          <span className="absolute -top-1 left-2 whitespace-nowrap text-green-300 font-bold">{formatDe(target)}{unit ? ` ${unit}` : ''}</span>
        </div>
      )}
      <span className="absolute top-16 left-0 text-sm text-gray-400">{formatDe(lo)}</span>
      <span className="absolute top-16 right-0 text-sm text-gray-400">{formatDe(hi)}</span>
    </div>
  )
}

/** Bild zur Frage (app/api/live/bild/[imageId]); Größe per className. `screenKey` für den Bildschirm ohne Anmeldung. */
export function QuestionImage({ imageId, className, screenKey }: { imageId: string | null; className: string; screenKey?: string }) {
  if (!imageId) return null
  // eslint-disable-next-line @next/next/no-img-element -- Bild aus dem eigenen, zugriffsgeschützten Speicher
  return <img src={liveImageUrl(imageId, screenKey)} alt="Bild zur Frage" className={`${className} object-contain rounded-lg`} />
}

/**
 * Freitext: die richtigen Antworten (falls eingetragen) und die gegebenen, gleiche zusammengefasst,
 * häufigste zuerst, richtige mit Haken (von Hand gewertete mit Rahmen). `onPick` macht sie
 * anklickbar (Leinwand: auswählen, dann werten oder ausblenden), `selected` hebt eine hervor.
 */
export function TextAnswerList({
  accepted,
  answers,
  tone = 'dark',
  onPick,
  selected
}: {
  accepted: string[]
  answers: (WordCount & { correct: boolean; judged?: boolean })[]
  tone?: 'dark' | 'light'
  onPick?: (word: WordCount) => void
  selected?: string | null
}) {
  const dark = tone === 'dark'
  return (
    <div className="space-y-3">
      {accepted.length > 0 && (
        <p className={dark ? 'text-3xl md:text-4xl font-bold text-center text-green-300' : 'text-sm font-semibold text-green-800 dark:text-green-200'}>
          Richtig: {accepted.join(' / ')}
        </p>
      )}
      {answers.length > 0 && (
        <ul className={`flex flex-wrap gap-2 ${dark ? 'justify-center' : ''}`} aria-label="Gegebene Antworten">
          {answers.map(a => {
            const style = a.correct
              ? (dark ? 'bg-green-600 text-white' : 'bg-green-100 dark:bg-green-900 text-green-900 dark:text-green-200')
              : (dark ? 'bg-white/15 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200')
            const mark = a.judged ? (a.correct ? 'richtig (gewertet)' : 'falsch (gewertet)') : a.correct ? 'richtig' : null
            const content = (
              <>
                {a.text}
                {mark && <span aria-label={mark} title={mark}>{a.correct ? ' ✓' : ' ✗'}</span>}
                <span className="ml-2 tabular-nums opacity-75">{a.count}</span>
              </>
            )
            const ring = selected === a.key ? 'ring-4 ring-white' : a.judged ? `outline-2 outline-dashed outline-offset-2 ${dark ? 'outline-white/70' : 'outline-gray-500'}` : ''
            return (
              <li key={a.key} className={`${style} ${ring} rounded-full ${dark ? 'px-4 py-1.5 text-xl' : 'px-3 py-1 text-sm'} font-semibold`}>
                {onPick ? <button type="button" onClick={() => onPick(a)} aria-pressed={selected === a.key}>{content}</button> : content}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/**
 * Rangfolge: gemeinsames Ergebnis nach Borda (rankingResult in app/lib/live.ts), beste zuerst, mit Balken,
 * Durchschnittsplatz und wie oft auf Platz 1. Als Quiz (`solution` = Antwort-IDs in richtiger Reihenfolge) steht
 * darunter die Lösung. `shapeOf` gibt die Form einer Antwort wie auf Leinwand und Handys (Index in rankingOrder).
 */
export function RankingList({
  rows,
  solution,
  tone = 'dark',
  shapeOf,
  compact = false
}: {
  rows: RankingRow[]
  solution: string[] | null
  tone?: 'dark' | 'light'
  shapeOf?: (id: string) => number
  compact?: boolean
}) {
  const dark = tone === 'dark'
  const max = Math.max(1, ...rows.map(r => r.points))
  const label = (id: string) => rows.find(r => r.id === id)?.label ?? ''
  const answered = rows.some(r => r.averageRank !== null)
  return (
    <div className="space-y-3">
      {answered ? (
        <ol className={compact ? 'space-y-1' : 'space-y-2'} aria-label="Gemeinsame Rangfolge">
          {rows.map((row, place) => {
            const shape = shapeOf?.(row.id)
            return (
              <li key={row.id} className={dark ? `rounded-lg bg-white/10 ${compact ? 'px-3 py-1.5' : 'px-4 py-3 text-xl md:text-2xl'}` : 'text-sm'}>
                <div className="flex items-center gap-3">
                  <span className={`${dark ? 'w-8' : 'w-5'} text-right font-black`}>{place + 1}.</span>
                  {shape !== undefined && (
                    <span className={`${ANSWER_STYLES[shape % ANSWER_STYLES.length].bg} rounded p-1`}><AnswerShape index={shape} className={compact || !dark ? 'w-4 h-4' : 'w-6 h-6'} /></span>
                  )}
                  <span className="grow font-semibold break-words">{row.label}</span>
                  <span className={`tabular-nums text-right ${dark ? 'text-gray-300 text-base' : 'text-gray-500 dark:text-gray-400'}`}>
                    {row.averageRank !== null && `Ø Platz ${formatDe(Math.round(row.averageRank * 10) / 10)}`}
                    {/* Als Quiz nur der Durchschnittsplatz - Borda-Punkte sähen sonst wie Quizpunkte aus. */}
                    {!compact && !solution && ` · ${row.points} Punkt${row.points === 1 ? '' : 'e'}`}
                    {!compact && !solution && row.first > 0 && ` · ${row.first}× vorn`}
                  </span>
                </div>
                {!compact && (
                  <div className={`${dark ? 'ml-11 mt-2 h-2 bg-black/20' : 'ml-8 mt-1 h-1.5 bg-gray-100 dark:bg-gray-700'} rounded overflow-hidden`}>
                    <div className={`${dark ? 'bg-white' : 'bg-blue-500'} h-full`} style={{ width: `${(row.points / max) * 100}%` }} />
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      ) : (
        <p className={dark ? 'text-gray-400' : 'text-sm text-gray-500 dark:text-gray-400'}>Noch keine vollständige Rangfolge.</p>
      )}
      {solution && (
        <p className={dark ? `${compact ? 'text-base' : 'text-2xl md:text-3xl'} font-bold text-center text-green-300` : 'text-sm font-semibold text-green-800 dark:text-green-200'}>
          Richtig: {solution.map((id, i) => `${i + 1}. ${label(id)}`).join(' · ')}
        </p>
      )}
    </div>
  )
}

/** Adresse eines Bildes zur Frage, auf dem Bildschirm (LiveSession.screenKey) mit dessen Schlüssel. */
export function liveImageUrl(imageId: string, screenKey?: string): string {
  return `/api/live/bild/${imageId}${screenKey ? `?k=${encodeURIComponent(screenKey)}` : ''}`
}
