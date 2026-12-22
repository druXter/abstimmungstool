'use client'

import { useState, useTransition } from 'react'
import { suggestLiveQuestions } from '../live-actions'
import { AI_DIFFICULTIES, AI_MAX_QUESTIONS, AI_MAX_TOPIC_LENGTH, type AiDifficulty } from '../lib/live-ai'
import { parseQuestionText, type ImportedQuestion } from '../lib/live-import'
import { buttonClass, hintClass, inputClass, labelClass, Notice } from '../ui/kit'

const AI_ERRORS = {
  invalid: 'Bitte gib ein Thema ein.',
  off: 'Auf diesem Server nicht eingerichtet (OPENAI_API_KEY).',
  viele: 'Gerade sind keine weiteren Vorschläge möglich - bitte versuche es später noch einmal.',
  fehler: 'Das hat nicht geklappt. Bitte versuche es noch einmal, vielleicht mit einem anderen Thema.'
}

const count = (n: number) => `${n} Frage${n === 1 ? '' : 'n'}`

/**
 * Schneller zu Fragen (über den Fragen im Editor): aus eingefügtem Text (app/lib/live-import.ts, bleibt im Browser)
 * oder als KI-Vorschlag zu einem Thema (suggestLiveQuestions). Beides hängt die Fragen über `onAdd` nur ins Formular -
 * geprüft und gespeichert wird dort. Die Felder haben bewusst keinen Namen, sie gehören nicht zum Formular der Runde.
 * `ai` false = kein OPENAI_API_KEY (gesperrt), null = das Konto darf keine Runden anlegen (ausgeblendet).
 */
export default function QuestionTools({ onAdd, ai }: { onAdd: (questions: ImportedQuestion[]) => number; ai: boolean | null }) {
  const [text, setText] = useState('')
  const [firstIsCorrect, setFirstIsCorrect] = useState(true)
  const [topic, setTopic] = useState('')
  const [amount, setAmount] = useState(10)
  const [difficulty, setDifficulty] = useState<AiDifficulty>('mittel')
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ from: 'text' | 'ai'; tone: 'success' | 'error'; text: string } | null>(null)

  const added = (found: number, taken: number) =>
    taken < found ? `${count(taken)} übernommen, mehr als 50 pro Runde gehen nicht.` : `${count(taken)} übernommen.`

  const importText = () => {
    const result = parseQuestionText(text, { firstIsCorrect })
    if (result.questions.length === 0) {
      return setMessage({ from: 'text', tone: 'error', text: 'Darin wurden keine Fragen mit Antworten gefunden. Schreib je Zeile eine Frage und ihre Antworten, getrennt durch " / ".' })
    }
    const notes = [
      added(result.questions.length, onAdd(result.questions)),
      'Bitte unten prüfen, gespeichert wird erst mit der Runde.',
      result.skipped.length > 0 && `Ohne Antworten und deshalb übersprungen: ${result.skipped.slice(0, 5).map(s => `"${s.slice(0, 60)}"`).join(', ')}${result.skipped.length > 5 ? ' …' : ''}`,
      result.shortened && 'Zu lange Texte oder mehr als 6 Antworten wurden gekürzt.'
    ]
    setText('')
    setMessage({ from: 'text', tone: 'success', text: notes.filter(Boolean).join(' ') })
  }

  const suggest = () => {
    if (pending) return
    if (!topic.trim()) return setMessage({ from: 'ai', tone: 'error', text: AI_ERRORS.invalid })
    setMessage(null)
    startTransition(async () => {
      try {
        const result = await suggestLiveQuestions(topic, amount, difficulty)
        setMessage(result.ok
          ? { from: 'ai', tone: 'success', text: `${added(result.questions.length, onAdd(result.questions))} Bitte unten prüfen: Auch eine KI irrt sich. Gespeichert wird erst mit der Runde.` }
          : { from: 'ai', tone: 'error', text: AI_ERRORS[result.reason] })
      } catch {
        // Verbindung weg (z.B. Deploy während der Anfrage).
        setMessage({ from: 'ai', tone: 'error', text: AI_ERRORS.fehler })
      }
    })
  }

  const notice = (from: 'text' | 'ai') => message?.from === from && <Notice tone={message.tone}>{message.text}</Notice>
  const summaryClass = 'cursor-pointer text-sm font-medium text-gray-800 dark:text-gray-200'
  const boxClass = 'rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800'

  return (
    <div className="space-y-3">
      <details className={boxClass}>
        <summary className={summaryClass}>Fragen aus Text übernehmen</summary>
        <div className="mt-3 space-y-3">
          <div>
            <label htmlFor="live-import" className={labelClass}>Fragen und Antworten</label>
            <textarea
              id="live-import" rows={6} maxLength={50_000} value={text} onChange={e => setText(e.target.value)} className={inputClass}
              placeholder={'Hauptstadt von Frankreich? / Paris / Lyon / Nizza\nGrößter Planet? / Jupiter / Saturn / Mars'}
            />
            <p className={hintClass}>
              Eine Frage pro Zeile, Antworten mit &quot; / &quot; getrennt (oder aus einer Tabelle kopiert). Auch Listen aus einer
              Notiz oder einem Chat gehen: Frage, darunter die Antworten, die richtige mit ✓ oder einer Zeile &quot;Antwort: B&quot;.
              Eine Frage mit nur einer Antwort wird zum Eintippen.
            </p>
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={firstIsCorrect} onChange={e => setFirstIsCorrect(e.target.checked)} className="w-4 h-4" />
            Ist nichts markiert, ist die erste Antwort die richtige (wird gemischt)
          </label>
          <button type="button" onClick={importText} disabled={!text.trim()} className={buttonClass('secondary')}>Übernehmen</button>
          {notice('text')}
        </div>
      </details>

      {ai !== null && (
        <details className={boxClass}>
          <summary className={summaryClass}>Fragen von der KI vorschlagen lassen</summary>
          {ai ? (
            <div className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                <div>
                  <label htmlFor="live-ai-topic" className={labelClass}>Thema</label>
                  <input
                    id="live-ai-topic" maxLength={AI_MAX_TOPIC_LENGTH} value={topic} onChange={e => setTopic(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); suggest() } }}
                    placeholder="z.B. Weltraum, für Kinder ab 8" className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="live-ai-count" className={labelClass}>Anzahl</label>
                  <select id="live-ai-count" value={amount} onChange={e => setAmount(Number(e.target.value))} className={inputClass}>
                    {[3, 5, 10, 15, AI_MAX_QUESTIONS].map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="live-ai-difficulty" className={labelClass}>Schwierigkeit</label>
                  <select id="live-ai-difficulty" value={difficulty} onChange={e => setDifficulty(e.target.value as AiDifficulty)} className={inputClass}>
                    {AI_DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>
              <p className={hintClass}>
                An OpenAI gehen nur Thema, Anzahl und Schwierigkeit - bitte keine Namen oder andere persönliche Angaben
                eintragen. Bei Aktuellem kennt die KI oft nicht den neuesten Stand.
              </p>
              <button type="button" onClick={suggest} disabled={pending} className={buttonClass('secondary')}>{pending ? 'Fragen werden geschrieben …' : 'Vorschlagen'}</button>
              {notice('ai')}
            </div>
          ) : (
            <p className={hintClass}>{AI_ERRORS.off}</p>
          )}
        </details>
      )}
    </div>
  )
}
