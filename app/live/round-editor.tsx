'use client'

import { useState } from 'react'
import { hintClass } from '../ui/kit'
import QuestionsEditor, { type EditorQuestion } from './questions-editor'

const labelRow = 'flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200'

/**
 * Spielart und Fragen einer Live-Runde (Anlegen und Bearbeiten): Team-Modus (LiveSession.teamMode) und Minigolf
 * (LiveSession.golf) schließen sich aus, und von Minigolf hängt ab, welche Fragearten der Editor anbietet. Mit der
 * Warteliste (LiveSession.suggestOpen, nur Minigolf) geht es auch ganz ohne eigene Fragen.
 */
export default function RoundEditor({ teamMode = false, golf: savedGolf = false, suggestOpen = false, initial, ai }: {
  teamMode?: boolean
  golf?: boolean
  suggestOpen?: boolean
  initial?: EditorQuestion[]
  ai: boolean | null
}) {
  const [team, setTeam] = useState(teamMode)
  const [golf, setGolf] = useState(savedGolf)
  const [suggest, setSuggest] = useState(suggestOpen)

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
        <div>
          <label className={`${labelRow} ${golf ? 'opacity-60' : 'cursor-pointer'}`}>
            <input type="checkbox" name="teamMode" checked={team && !golf} disabled={golf} onChange={e => setTeam(e.target.checked)} className="h-4 w-4" />
            Team-Modus: ein Handy pro Team
          </label>
          <p className={hintClass}>
            {golf
              ? 'Geht nicht zusammen mit Minigolf: Dort antwortet jede Person für sich mit Ja oder Nein.'
              : 'Mehrere spielen zusammen an einem Handy: Statt eines Spitznamens gibt es einen Teamnamen, und jedes Team kann eintragen, wer mitspielt. Punkte zählen für das Team.'}
          </p>
        </div>
        <div>
          <label className={`${labelRow} cursor-pointer`}>
            <input type="checkbox" name="golf" checked={golf} onChange={e => setGolf(e.target.checked)} className="h-4 w-4" />
            Minigolf: „Wer hat schon mal …?“
          </label>
          <p className={hintClass}>
            Alle antworten anonym mit Ja oder Nein und schätzen, wie viele Ja sagen. Jede Stelle daneben ist ein Punkt, die
            wenigsten Punkte gewinnen. Ab 3 Teilnehmenden.
          </p>
        </div>
        {golf && (
          <div className="ml-6">
            <label className={`${labelRow} cursor-pointer`}>
              <input type="checkbox" name="suggestOpen" checked={suggest} onChange={e => setSuggest(e.target.checked)} className="h-4 w-4" />
              Warteliste: Teilnehmende dürfen Fragen vorschlagen
            </label>
            <p className={hintClass}>
              Vorschläge kommen vom Handy und erscheinen erst, wenn du sie auf der Leinwand übernimmst. Eigene Fragen sind
              dann freiwillig: Du kannst alle entfernen und nur mit der Warteliste spielen.
            </p>
          </div>
        )}
      </div>
      <QuestionsEditor initial={initial} ai={ai} golf={golf} optional={golf && suggest} />
    </div>
  )
}
