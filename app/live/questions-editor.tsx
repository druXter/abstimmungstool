'use client'

import { useEffect, useRef, useState } from 'react'
import type { LiveQuestionKind } from '@prisma/client'
import type { ImportedQuestion } from '../lib/live-import'
import QuestionTools from './question-tools'
import { ANSWER_STYLES, AnswerShape } from './shapes'

export type EditorQuestion = {
  text: string
  kind: LiveQuestionKind
  timeLimit: number
  answers: { label: string; correct: boolean }[]
  /** Schätzfrage: als Text, damit "1,5" beim Tippen nicht verloren geht. */
  target: string
  tolerance: string
  unit: string
  /** Bereits gespeichertes Bild (beim Bearbeiten). */
  imageId: string | null
  /** Bild auf der Leinwand nach und nach aufdecken. */
  imageReveal: boolean
  /** Rangfolge als Quiz: Die Reihenfolge der Antworten ist die Lösung. */
  orderQuiz?: boolean
}

// Spiegeln die Grenzen aus app/lib/live.ts und app/lib/live-images.ts (die Server Action prüft selbst noch einmal).
const MAX_QUESTIONS = 50
const MIN_ANSWERS = 2
const MAX_ANSWERS = 6
const TIME_LIMITS = [5, 10, 20, 30, 60, 90, 120, 240]
const IMAGE_MAX_SIDE = 1600

const KINDS: { kind: LiveQuestionKind; label: string; hint: string }[] = [
  { kind: 'CHOICE', label: 'Auswahl', hint: 'Eine Antwort wählen. Mit markierter richtiger Antwort eine Quizfrage (Punkte nach Schnelligkeit).' },
  { kind: 'MULTI', label: 'Mehrfachauswahl', hint: 'Mehrere Antworten wählen. Als Quiz zählt nur genau die richtige Kombination.' },
  { kind: 'RANKING', label: 'Rangfolge', hint: 'Alle Antworten in die eigene Reihenfolge bringen (antippen: zuerst der Favorit). Die Leinwand zeigt die gemeinsame Rangfolge: Platz 1 von n Antworten bringt n-1 Punkte, Platz 2 n-2 usw. (Borda). Als Quiz zählt nur genau die richtige Reihenfolge.' },
  { kind: 'TEXT', label: 'Freitext', hint: 'Antwort frei eintippen (z.B. zum Bild-Rätsel). Mit richtigen Antworten eine Quizfrage: Groß-/Kleinschreibung, Akzente, Satzzeichen und kleine Tippfehler zählen nicht.' },
  { kind: 'ESTIMATE', label: 'Schätzfrage', hint: 'Eine Zahl schätzen. Mit richtigem Wert eine Quizfrage: Punkte nach Nähe, außerhalb der Toleranz keine.' },
  { kind: 'GUESS', label: 'Ja/Nein mit Schätzung', hint: 'Alle antworten anonym mit Ja oder Nein und schätzen, wie viele Ja sagen. Gespeichert wird nur die Zahl der Ja-Stimmen, nicht von wem sie kommen - auch du siehst es nicht.' },
  { kind: 'WORDCLOUD', label: 'Wortwolke', hint: 'Ein kurzer Begriff pro Person, die Leinwand zeigt eine Wortwolke. Keine Punkte; Unpassendes lässt sich dort ausblenden.' }
]

function emptyQuestion(golf = false): EditorQuestion {
  return {
    text: '', kind: golf ? 'GUESS' : 'CHOICE', timeLimit: golf ? 30 : 20, target: '', tolerance: '', unit: '', imageId: null, imageReveal: false,
    answers: Array.from({ length: 4 }, () => ({ label: '', correct: false }))
  }
}

const YES_NO = ['Ja', 'Nein']

/**
 * Minigolf ein- oder ausgeschaltet: GUESS gibt es nur dort. Beim Ausschalten bleibt die Frage als Ja/Nein-Umfrage
 * erhalten, beim Einschalten werden leere und Ja/Nein-Umfragen zu GUESS - ein Fehlklick verliert so nichts.
 */
function convertForGolf<T extends EditorQuestion & { preview: string | null }>(q: T, golf: boolean): T {
  if (isBlank(q)) return { ...q, ...emptyQuestion(golf) }
  const labels = q.answers.map(a => a.label.trim()).filter(Boolean)
  const yesNo = q.kind === 'CHOICE' && labels.join('|') === YES_NO.join('|') && !q.answers.some(a => a.correct)
  if (golf && yesNo) return { ...q, kind: 'GUESS', answers: emptyQuestion().answers }
  if (!golf && q.kind === 'GUESS') return { ...q, kind: 'CHOICE', answers: YES_NO.map(label => ({ label, correct: false })) }
  return q
}

/** Noch nichts eingetragen - macht beim Übernehmen fertiger Fragen Platz. */
function isBlank(q: EditorQuestion & { preview: string | null }): boolean {
  return !q.text.trim() && !q.imageId && !q.preview && !q.target.trim() && q.answers.every(a => !a.label.trim())
}

/**
 * Verkleinert ein Bild im Browser und kodiert es als JPEG neu: kleinere Uploads, und EXIF-Daten
 * (z.B. der Aufnahmeort eines Handyfotos) fallen dabei weg. Transparenz wird weiß hinterlegt.
 */
async function shrinkImage(file: File): Promise<File> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    return blob ? new File([blob], 'bild.jpg', { type: 'image/jpeg' }) : file
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Fragen einer Live-Runde bearbeiten: Text, Art, Zeitlimit, je nach Art Antworten (mit richtigen),
 * richtige Freitext-Antworten oder Schätzwert, optional ein Bild (auch zum Aufdecken). Die Felder heißen q<i>_… (gelesen von parseQuestions in
 * app/live-actions.ts) und werden nach jedem Verschieben/Löschen neu durchnummeriert. Darüber: Fragen aus Text oder von
 * der KI übernehmen (question-tools.tsx, dort auch `ai`). In Minigolf-Runden (`golf`) gibt es GUESS, dafür keine
 * richtigen Lösungen und keine Werkzeuge für Quizfragen. `optional`: Die Runde darf auch ohne Fragen anfangen (Warteliste).
 */
export default function QuestionsEditor({ initial, ai, golf, optional }: { initial?: EditorQuestion[]; ai: boolean | null; golf: boolean; optional: boolean }) {
  // Stabile Schlüssel, damit React beim Verschieben die richtigen Felder (auch die Dateiauswahl) behält.
  const [questions, setQuestions] = useState(() => (initial && (initial.length > 0 || optional) ? initial : [emptyQuestion(golf)]).map((q, i) => ({ ...q, key: i, preview: null as string | null })))
  const nextKey = useRef(questions.length)
  // Stand für addQuestions: Der KI-Vorschlag kommt erst Sekunden nach dem Klick, bis dahin kann weitergetippt worden sein.
  const latest = useRef(questions)
  useEffect(() => { latest.current = questions }, [questions])
  const [shownGolf, setShownGolf] = useState(golf)
  if (shownGolf !== golf) {
    setShownGolf(golf)
    setQuestions(qs => qs.map(q => convertForGolf(q, golf)))
  }
  // Ohne Warteliste braucht es wieder mindestens eine Frage.
  if (!optional && questions.length === 0) setQuestions([{ ...emptyQuestion(golf), key: -1, preview: null }])

  /** Fertige Fragen anhängen (leere weichen), höchstens bis MAX_QUESTIONS. Gibt zurück, wie viele gepasst haben. */
  const addQuestions = (incoming: ImportedQuestion[]): number => {
    const kept = latest.current.filter(q => !isBlank(q))
    const taken = incoming.slice(0, MAX_QUESTIONS - kept.length)
    if (taken.length > 0) setQuestions([...kept, ...taken.map(q => ({ ...emptyQuestion(), ...q, key: nextKey.current++, preview: null }))])
    return taken.length
  }

  const update = (index: number, change: (q: EditorQuestion) => Partial<EditorQuestion & { preview: string | null }>) =>
    setQuestions(qs => qs.map((q, i) => (i === index ? { ...q, ...change(q) } : q)))

  const move = (index: number, delta: number) =>
    setQuestions(qs => {
      const target = index + delta
      if (target < 0 || target >= qs.length) return qs
      const copy = [...qs]
      ;[copy[index], copy[target]] = [copy[target], copy[index]]
      return copy
    })

  const pickImage = async (index: number, input: HTMLInputElement) => {
    const file = input.files?.[0]
    if (!file) return update(index, () => ({ preview: null }))
    try {
      const small = await shrinkImage(file)
      const transfer = new DataTransfer()
      transfer.items.add(small)
      input.files = transfer.files
      update(index, () => ({ preview: URL.createObjectURL(small) }))
    } catch {
      // Kein dekodierbares Bild (oder alter Browser ohne DataTransfer): Originaldatei, der Server prüft.
      update(index, () => ({ preview: null }))
    }
  }

  return (
    <div className="space-y-4">
      {!golf && <QuestionTools onAdd={addQuestions} ai={ai} />}
      {questions.map((q, i) => {
        const hasAnswers = q.kind === 'CHOICE' || q.kind === 'MULTI' || q.kind === 'RANKING'
        const ranking = q.kind === 'RANKING'
        return (
          <fieldset key={q.key} className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 space-y-3">
            <legend className="text-sm font-medium px-1">Frage {i + 1}</legend>
            <div className="flex flex-wrap gap-2 justify-end text-xs">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="text-blue-700 dark:text-blue-300 hover:underline disabled:opacity-40">nach oben</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === questions.length - 1} className="text-blue-700 dark:text-blue-300 hover:underline disabled:opacity-40">nach unten</button>
              <button
                type="button" disabled={questions.length === 1 && !optional}
                onClick={() => setQuestions(qs => qs.filter((_, other) => other !== i))}
                className="text-red-700 dark:text-red-300 hover:underline disabled:opacity-40"
              >
                Frage entfernen
              </button>
            </div>
            <div>
              <label htmlFor={`q${i}_text`} className="sr-only">Frage {i + 1}</label>
              <input
                id={`q${i}_text`} name={`q${i}_text`} required maxLength={200} value={q.text}
                onChange={e => update(i, () => ({ text: e.target.value }))}
                placeholder={q.kind === 'GUESS' ? 'z.B. Wer ist schon mal schwarzgefahren?' : 'z.B. Wie viele Beine hat eine Spinne?'}
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="flex items-center gap-2">
                <label htmlFor={`q${i}_kind`}>Art</label>
                <select
                  id={`q${i}_kind`} name={`q${i}_kind`} value={q.kind}
                  onChange={e => update(i, () => ({ kind: e.target.value as LiveQuestionKind }))}
                  className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-1.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
                >
                  {KINDS.filter(k => golf || k.kind !== 'GUESS').map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                </select>
              </span>
              <span className="flex items-center gap-2">
                <label htmlFor={`q${i}_time`}>Zeitlimit</label>
                <select
                  id={`q${i}_time`} name={`q${i}_time`} value={q.timeLimit}
                  onChange={e => update(i, () => ({ timeLimit: Number(e.target.value) }))}
                  className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-1.5 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
                >
                  {TIME_LIMITS.map(t => <option key={t} value={t}>{t} Sekunden</option>)}
                  <option value={0}>ohne (du löst auf)</option>
                </select>
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {golf && q.kind !== 'GUESS'
                ? 'In einer Minigolf-Runde eine Umfrage ohne Punkte - gewertet wird nur "Ja/Nein mit Schätzung".'
                : KINDS.find(k => k.kind === q.kind)!.hint}
            </p>

            {hasAnswers && (
              <>
                <ul className="space-y-2">
                  {q.answers.map((a, j) => (
                    <li key={j} className="flex items-center gap-2">
                      <span className={`${ANSWER_STYLES[j].bg} rounded p-1.5`}><AnswerShape index={j} className="w-4 h-4" /></span>
                      <input
                        name={`q${i}_a${j}`} maxLength={100} value={a.label} required={j < MIN_ANSWERS} aria-label={`Frage ${i + 1}, Antwort ${j + 1}`}
                        onChange={e => update(i, prev => ({ answers: prev.answers.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) }))}
                        placeholder={`Antwort ${j + 1}${j < MIN_ANSWERS ? '' : ' (optional)'}`}
                        className="grow min-w-0 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
                      />
                      {ranking && (
                        <span className="flex text-xs">
                          {[-1, 1].map(delta => (
                            <button
                              key={delta} type="button" disabled={j + delta < 0 || j + delta >= q.answers.length}
                              aria-label={`Antwort ${j + 1} ${delta < 0 ? 'nach oben' : 'nach unten'}`}
                              onClick={() => update(i, prev => {
                                const answers = [...prev.answers]
                                ;[answers[j], answers[j + delta]] = [answers[j + delta], answers[j]]
                                return { answers }
                              })}
                              className="px-1 text-blue-700 dark:text-blue-300 disabled:opacity-30"
                            >
                              {delta < 0 ? '↑' : '↓'}
                            </button>
                          ))}
                        </span>
                      )}
                      <label className={`${ranking || golf ? 'hidden' : 'flex'} items-center gap-1 text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap cursor-pointer`}>
                        <input
                          type="checkbox" name={`q${i}_c${j}`} checked={a.correct}
                          onChange={e => update(i, prev => ({ answers: prev.answers.map((x, k) => (k === j ? { ...x, correct: e.target.checked } : x)) }))}
                          className="w-4 h-4"
                        />
                        richtig
                      </label>
                      {q.answers.length > MIN_ANSWERS && (
                        <button
                          type="button" aria-label={`Antwort ${j + 1} entfernen`}
                          onClick={() => update(i, prev => ({ answers: prev.answers.filter((_, k) => k !== j) }))}
                          className="text-gray-500 dark:text-gray-400 hover:text-red-700 dark:hover:text-red-300 px-1"
                        >
                          ✕
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {q.answers.length < MAX_ANSWERS && (
                  <button
                    type="button" onClick={() => update(i, prev => ({ answers: [...prev.answers, { label: '', correct: false }] }))}
                    className="text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline"
                  >
                    + Antwort hinzufügen
                  </button>
                )}
                {ranking && !golf && (
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox" name={`q${i}_order`} checked={!!q.orderQuiz}
                      onChange={e => update(i, () => ({ orderQuiz: e.target.checked }))}
                      className="w-4 h-4"
                    />
                    Diese Reihenfolge ist die richtige (Quiz)
                  </label>
                )}
                {!golf && <p className="text-xs text-gray-500 dark:text-gray-400">
                  {ranking
                    ? q.orderQuiz
                      ? 'Quizfrage, z.B. "Sortiere nach Erscheinungsjahr, das älteste zuerst": Trag die Antworten in der richtigen Reihenfolge ein (↑/↓ zum Verschieben), die Handys zeigen sie gemischt. Punkte nur für genau die richtige Reihenfolge - je schneller, desto mehr.'
                      : 'Umfrage: Jede*r bringt alle Antworten in die eigene Reihenfolge, die Leinwand zeigt die gemeinsame Rangfolge (keine Punkte).'
                    : !q.answers.some(a => a.correct)
                    ? 'Ohne richtige Antwort ist es eine reine Umfragefrage (keine Punkte).'
                    : q.kind === 'CHOICE' && q.answers.filter(a => a.correct).length > 1
                      ? 'Quizfrage mit mehreren richtigen Antworten: Gewählt wird nur eine, jede der markierten zählt als richtig. Sollen alle zusammen gewählt werden, nimm "Mehrfachauswahl".'
                      : q.kind === 'MULTI'
                        ? 'Quizfrage: Punkte nur, wer genau alle markierten Antworten wählt - je schneller, desto mehr.'
                        : 'Quizfrage: Wer richtig antwortet, bekommt Punkte - je schneller, desto mehr.'}
                </p>}
              </>
            )}

            {q.kind === 'TEXT' && !golf && (
              <div className="space-y-2">
                <ul className="space-y-2">
                  {q.answers.map((a, j) => (
                    <li key={j} className="flex items-center gap-2">
                      <input
                        name={`q${i}_a${j}`} maxLength={100} value={a.label} aria-label={`Frage ${i + 1}, richtige Antwort ${j + 1}`}
                        onChange={e => update(i, prev => ({ answers: prev.answers.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) }))}
                        placeholder={j === 0 ? 'Richtige Antwort (optional), z.B. Eiffelturm' : 'Weitere Schreibweise (optional)'}
                        className="grow min-w-0 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
                      />
                      {q.answers.length > 1 && (
                        <button
                          type="button" aria-label={`Richtige Antwort ${j + 1} entfernen`}
                          onClick={() => update(i, prev => ({ answers: prev.answers.filter((_, k) => k !== j) }))}
                          className="text-gray-500 dark:text-gray-400 hover:text-red-700 dark:hover:text-red-300 px-1"
                        >
                          ✕
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {q.answers.length < MAX_ANSWERS && (
                  <button
                    type="button" onClick={() => update(i, prev => ({ answers: [...prev.answers, { label: '', correct: false }] }))}
                    className="text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline"
                  >
                    + Weitere Schreibweise
                  </button>
                )}
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {q.answers.some(a => a.label.trim())
                    ? 'Quizfrage: Jede eingetragene Antwort zählt als richtig, je schneller, desto mehr Punkte. Abkürzungen oder Spitznamen (z.B. "Arnie") als eigene Schreibweise eintragen.'
                    : 'Ohne richtige Antwort eine offene Frage: Die Leinwand zeigt nach der Auflösung alle Antworten (keine Punkte).'}
                </p>
              </div>
            )}

            {q.kind === 'ESTIMATE' && (
              <div className="grid gap-2 sm:grid-cols-3 text-sm">
                {!golf && <>
                <label className="space-y-1">
                  <span className="block">Richtiger Wert (optional)</span>
                  <input
                    name={`q${i}_target`} inputMode="decimal" value={q.target} onChange={e => update(i, () => ({ target: e.target.value }))}
                    aria-label={`Frage ${i + 1}, richtiger Wert`} placeholder="z.B. 8848" className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block">Toleranz (±)</span>
                  <input
                    name={`q${i}_tolerance`} inputMode="decimal" value={q.tolerance} onChange={e => update(i, () => ({ tolerance: e.target.value }))}
                    aria-label={`Frage ${i + 1}, Toleranz`} placeholder="Standard: 10 %" className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
                  />
                </label>
                </>}
                <label className="space-y-1">
                  <span className="block">Einheit (optional)</span>
                  <input
                    name={`q${i}_unit`} maxLength={20} value={q.unit} onChange={e => update(i, () => ({ unit: e.target.value }))}
                    aria-label={`Frage ${i + 1}, Einheit`} placeholder="z.B. m" className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
                  />
                </label>
                <p className="sm:col-span-3 text-xs text-gray-500 dark:text-gray-400">
                  {!golf && q.target.trim()
                    ? 'Quizfrage: genau getroffen 1000 Punkte, am Rand der Toleranz 500, außerhalb keine.'
                    : 'Ohne richtigen Wert eine reine Umfrage: Die Leinwand zeigt Median, Durchschnitt und die Verteilung.'}
                </p>
              </div>
            )}

            <div className="text-sm space-y-2">
              <label className="block">
                <span className="block mb-1">Bild (optional, wird auf der Leinwand und den Handys gezeigt)</span>
                <input
                  type="file" name={`q${i}_image`} accept="image/jpeg,image/png,image/webp,image/gif"
                  aria-label={`Frage ${i + 1}, Bild`}
                  onChange={e => pickImage(i, e.currentTarget)}
                  className="max-w-full text-sm"
                />
              </label>
              {q.imageId && <input type="hidden" name={`q${i}_imageId`} value={q.imageId} />}
              {(q.preview || q.imageId) && (
                <div className="flex items-start gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Vorschau aus dem eigenen Speicher bzw. lokaler Datei */}
                  <img src={q.preview ?? `/api/live/bild/${q.imageId}`} alt={`Bild zu Frage ${i + 1}`} className="max-h-32 rounded border" />
                  <div className="space-y-2">
                    <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-400 cursor-pointer">
                      <input
                        type="checkbox" name={`q${i}_reveal`} checked={q.imageReveal}
                        onChange={e => update(i, () => ({ imageReveal: e.target.checked }))}
                        className="w-4 h-4"
                      />
                      Nach und nach aufdecken
                    </label>
                    {q.imageId && !q.preview && (
                      <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-400 cursor-pointer">
                        <input type="checkbox" name={`q${i}_noimage`} className="w-4 h-4" />
                        Bild entfernen
                      </label>
                    )}
                  </div>
                </div>
              )}
              {q.imageReveal && (q.preview || q.imageId) && (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Zum Erraten (z.B. Promi oder Sehenswürdigkeit): Die Leinwand legt 25 Kacheln über das Bild,{' '}
                  {q.timeLimit
                    ? 'die bis zum Ende des Zeitlimits nach und nach aufgehen; mit "Stück aufdecken" geht es schneller.'
                    : 'die du mit "Stück aufdecken" einzeln öffnest.'}
                  {' '}Auf den Handys erscheint das Bild erst bei der Auflösung.
                </p>
              )}
            </div>
          </fieldset>
        )
      })}

      {questions.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-400">Keine eigenen Fragen - gespielt wird, was du aus der Warteliste übernimmst.</p>}
      {questions.length < MAX_QUESTIONS && (
        <button
          type="button"
          onClick={() => {
            const key = nextKey.current++
            setQuestions(qs => [...qs, { ...emptyQuestion(golf), key, preview: null }])
          }}
          className="text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline"
        >
          + Weitere Frage
        </button>
      )}
    </div>
  )
}
