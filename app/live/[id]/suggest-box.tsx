'use client'

import { useState, useTransition } from 'react'
import { addLiveSuggestion, withdrawLiveSuggestion, type SuggestResult } from '../../live-actions'

// Spiegelt MAX_QUESTION_LENGTH und MAX_SUGGESTIONS_PER_PLAYER aus app/lib/live.ts (die Server Action prüft selbst).
const MAX_LENGTH = 200
const MAX_WAITING = 3

const ERRORS: Record<Extract<SuggestResult, { ok: false }>['reason'], string> = {
  gone: 'Du bist nicht mehr Teil dieser Live-Runde.',
  closed: 'Gerade werden keine Vorschläge angenommen.',
  invalid: 'Bitte gib eine Frage ein.',
  limit: `Mehr als ${MAX_WAITING} Vorschläge von dir können nicht gleichzeitig warten.`,
  full: 'Die Warteliste ist gerade voll - versuche es später noch einmal.'
}

/**
 * Minigolf auf dem Handy: eigene Fragen in die Warteliste stellen und wartende wieder zurückziehen. Der Entwurf
 * (`value`) liegt im Player, weil dieses Feld während einer offenen Frage verschwindet.
 */
export default function SuggestBox({ sessionId, open, waiting, value, onChange, onDone }: {
  sessionId: string
  open: boolean
  waiting: { id: string; text: string }[]
  value: string
  onChange: (value: string) => void
  onDone: () => void
}) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  if (!open && waiting.length === 0) return null

  const add = () =>
    startTransition(async () => {
      const result = await addLiveSuggestion(sessionId, value).catch(() => null)
      if (result?.ok) onChange('')
      setMessage(result?.ok ? { ok: true, text: 'Danke, steht in der Warteliste.' } : { ok: false, text: result ? ERRORS[result.reason] : 'Das hat nicht geklappt - bitte versuche es noch einmal.' })
      onDone()
    })

  const withdraw = (id: string) =>
    startTransition(async () => {
      await withdrawLiveSuggestion(sessionId, id).catch(() => {})
      setMessage(null)
      onDone()
    })

  return (
    <section aria-label="Frage vorschlagen" className="space-y-3 rounded-lg bg-white/10 p-4 text-left">
      {open && (
        waiting.length >= MAX_WAITING ? (
          <p className="text-sm text-gray-300">Du hast {MAX_WAITING} Vorschläge in der Warteliste. Sobald einer drankommt, kannst du den nächsten einreichen.</p>
        ) : (
          <form className="space-y-2" onSubmit={e => { e.preventDefault(); if (value.trim()) add() }}>
            <label htmlFor="suggestion" className="block font-semibold">Eigene Frage vorschlagen</label>
            <textarea
              id="suggestion" rows={2} maxLength={MAX_LENGTH} value={value} placeholder="z.B. Wer ist schon mal schwarzgefahren?"
              onChange={e => { onChange(e.target.value); setMessage(null) }}
              className="w-full rounded-lg bg-white p-2 text-gray-900 placeholder:text-gray-500"
            />
            <button type="submit" disabled={pending || !value.trim()} className="w-full rounded-lg bg-white py-2 font-bold text-gray-900 disabled:opacity-50">
              In die Warteliste
            </button>
            <p className="text-xs text-gray-300">Eine Frage, auf die alle mit Ja oder Nein antworten können. Die Spielleitung wählt aus und sieht nicht, von wem sie kommt.</p>
          </form>
        )
      )}
      <p role="status" className={`text-sm empty:hidden ${message?.ok ? 'text-green-300' : 'text-amber-300'}`}>{message?.text}</p>
      {waiting.length > 0 && (
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Deine Vorschläge in der Warteliste</h2>
          <ul className="space-y-1">
            {waiting.map(s => (
              <li key={s.id} className="flex items-start justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{s.text}</span>
                <button type="button" disabled={pending} onClick={() => withdraw(s.id)} aria-label={`"${s.text}" zurückziehen`} className="shrink-0 underline disabled:opacity-50">zurückziehen</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
