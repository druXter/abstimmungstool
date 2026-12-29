'use client'

import { useState, useTransition } from 'react'
import type { LiveView } from '../../../lib/live'
import { rejectLiveSuggestion, takeLiveSuggestion } from '../../../live-actions'

/**
 * Warteliste einer Minigolf-Runde auf der Leinwand der Verwaltung (nie auf dem Bildschirm-Link): Vorschläge der
 * Teilnehmenden als nächste Frage oder ans Ende übernehmen, ablehnen, für neue Vorschläge öffnen oder schließen.
 */
export default function SuggestionQueue({ sessionId, view, disabled, onToggle, onDone }: {
  sessionId: string
  view: LiveView
  disabled: boolean
  onToggle: () => void
  onDone: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const waiting = view.suggestions ?? []
  const coming = view.questionCount - view.index - 1
  const busy = disabled || pending

  const run = (action: () => Promise<string | null>) =>
    startTransition(async () => {
      setError(await action().catch(() => 'Das hat nicht geklappt - bitte versuche es noch einmal.'))
      onDone()
    })
  const take = (id: string, next: boolean) =>
    run(async () => {
      const result = await takeLiveSuggestion(sessionId, id, next)
      return result === 'full' ? 'Mehr als 50 Fragen passen nicht in eine Runde.' : result === 'gone' ? 'Diesen Vorschlag gibt es nicht mehr.' : null
    })
  const reject = (id: string) => run(async () => { await rejectLiveSuggestion(sessionId, id); return null })

  const small = 'rounded bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-50'
  return (
    <section id="warteliste" aria-label="Warteliste" className="mb-4 max-h-[45vh] space-y-3 overflow-auto rounded-lg border border-white/20 bg-gray-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          Warteliste <span className="text-sm font-normal text-gray-300">· {coming === 0 ? 'keine Frage kommt noch' : coming === 1 ? '1 Frage kommt noch' : `${coming} Fragen kommen noch`}</span>
        </h2>
        <button type="button" disabled={busy} onClick={onToggle} className={small}>{view.suggestOpen ? 'Vorschläge schließen' : 'Vorschläge zulassen'}</button>
      </div>
      {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
      {waiting.length === 0 ? (
        <p className="text-sm text-gray-300">
          {view.suggestOpen ? 'Noch keine Vorschläge. Alle können auf dem Handy welche einreichen.' : 'Leer. Lass Vorschläge zu, dann können alle auf dem Handy welche einreichen.'}
        </p>
      ) : (
        <ul className="divide-y divide-white/10">
          {waiting.map(s => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="min-w-0 grow basis-60 break-words">{s.text}</span>
              <span className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => take(s.id, true)} className="rounded bg-green-700 px-3 py-1.5 text-sm font-semibold hover:bg-green-600 disabled:opacity-50">Als nächste</button>
                {coming > 0 && <button type="button" disabled={busy} onClick={() => take(s.id, false)} className={small}>Ans Ende</button>}
                <button type="button" disabled={busy} onClick={() => reject(s.id)} className={small}>Ablehnen</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
