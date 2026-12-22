// app/lib/live-import.ts
//
// Fragen für eine Live-Runde aus eingefügtem Text lesen (README „Live-Runden“, Fragen aus Text) - läuft im Browser im
// Editor (app/live/questions-editor.tsx), der Text verlässt das Gerät erst mit dem Speichern der Fragen. Rein und ohne
// Server-Abhängigkeiten (Unit-Tests). Verstanden werden die Formen, in denen Fragen üblicherweise vorliegen:
//
//   Hauptstadt von Frankreich? / Paris / Lyon / Nizza      eine Frage pro Zeile (auch mit | ; oder Tab, z.B. aus Excel)
//
//   1. Hauptstadt von Frankreich?                          Block mit einer Antwort pro Zeile, auch mit Leerzeile
//   A) Lyon                                                dazwischen; richtig markiert mit ✓, *, [x], (richtig)
//   B) Paris                                               oder einer Zeile „Antwort: B“
//   Antwort: B

/** Spiegeln die Grenzen aus app/lib/live.ts (die Server Action prüft selbst noch einmal). */
const MAX_ANSWERS = 6
const MAX_QUESTION_LENGTH = 200
const MAX_ANSWER_LENGTH = 100

export type ImportedQuestion = {
  text: string
  /** CHOICE eine richtige (oder keine) Antwort, MULTI mehrere richtige, TEXT nur eine richtige Antwort zum Eintippen. */
  kind: 'CHOICE' | 'MULTI' | 'TEXT'
  answers: { label: string; correct: boolean }[]
}

export type ImportResult = {
  questions: ImportedQuestion[]
  /** Zeilen, die wie eine Frage aussehen, zu denen es aber keine Antworten gibt. */
  skipped: string[]
  /** Mindestens eine Frage oder Antwort war zu lang oder hatte zu viele Antworten. */
  shortened: boolean
}

type Draft = { text: string; answers: { label: string; correct: boolean }[]; solution: string | null }

const QUESTION_NUMBER = /^(?:frage\s*\d*\s*[:.)]|\d{1,3}\s*[.):](?=\s))\s*/i
const ANSWER_MARKER = /^(?:[-–•+]\s+|\*\s+|[a-f]\s*[.):]\s+|[a-f]\)\s*|\d\s*[.)]\s+)/i
const CHECKBOX = /^\[\s*([xX✓✔]?)\s*\]\s*/
const SOLUTION = /^(?:richtige?\s+antwort(?:en)?|korrekte?\s+antwort(?:en)?|antwort(?:en)?|l(?:ö|oe)sung(?:en)?|richtig|correct(?:\s+answers?)?|answers?)\s*:\s*(.+)$/i
const CORRECT_WORD = /\s*[([](?:richtig|korrekt|correct)[)\]]\s*$/i
const CORRECT_SIGN = /[✓✔✅☑]️?/u

/** Auszeichnung aus Markdown (fett, Überschrift, Code) entfernen - Antworten aus einem Chat bringen sie oft mit. */
function plain(line: string): string {
  return line.replace(/\*\*|__|`/g, '').replace(/^\s*#{1,6}\s+/, '').replace(/[​-‏⁠﻿]/g, '').trim()
}

/** Markierung als richtig erkennen und entfernen: ✓, [x], (richtig), * direkt vor oder hinter der Antwort. */
function readAnswer(raw: string): { label: string; correct: boolean } {
  let label = raw.trim()
  let correct = false
  for (let changed = true; changed;) {
    const before = label
    const box = CHECKBOX.exec(label)
    if (box) {
      correct ||= box[1] !== ''
      label = label.slice(box[0].length)
    }
    label = label.replace(ANSWER_MARKER, '')
    changed = label !== before
  }
  const flat = label.replace(CORRECT_WORD, '').replace(CORRECT_SIGN, '').trim()
  if (flat !== label) correct = true
  label = flat
  const starred = label.replace(/^\*(?=\S)|(?<=\S)\s?\*$/, '')
  if (starred !== label) correct = true
  return { label: starred.trim(), correct }
}

/** Zeile „Frage / richtig / falsch …“ zerlegen; null, wenn sie kein Trennzeichen enthält. */
function splitRow(line: string): string[] | null {
  for (const separator of [/\t/, /\s*\|\s*/, /\s*;\s*/, /\s+\/\s+/]) {
    if (!separator.test(line)) continue
    let cells = line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split(separator).map(cell => cell.trim().replace(/^"(.*)"$/, '$1').trim()).filter(Boolean)
    // Laufende Nummer in der ersten Spalte einer Tabelle.
    if (cells.length > 2 && /^\d{1,3}[.)]?$/.test(cells[0])) cells = cells.slice(1)
    if (cells.length >= 2) return cells
  }
  return null
}

/** „Antwort: B“, „A, C“, „B) Paris“ oder der Text der Antwort selbst auf die Antworten anwenden. */
function applySolution(draft: Draft) {
  if (!draft.solution) return
  const parts = draft.solution.split(/\s*(?:,|;|\/|\||\bund\b|&)\s*/).filter(Boolean)
  if (draft.answers.length === 0) {
    // Nur die Lösung ohne Auswahl: eine Frage zum Eintippen, durch / getrennt weitere Schreibweisen.
    draft.answers = draft.solution.split(/\s+\/\s+/).map(label => ({ label: readAnswer(label).label, correct: true }))
    return
  }
  const same = (a: string, b: string) => a.toLocaleLowerCase('de-DE') === b.toLocaleLowerCase('de-DE')
  const whole = draft.answers.find(a => same(a.label, readAnswer(draft.solution!).label))
  if (whole) {
    whole.correct = true
    return
  }
  for (const part of parts) {
    const letter = /^([a-f])(?:\s*[.):].*)?$/i.exec(part)
    const hit = (letter && draft.answers[letter[1].toLowerCase().charCodeAt(0) - 97]) || draft.answers.find(a => same(a.label, part))
    if (hit) hit.correct = true
  }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Eine Auswahlfrage mit einer richtigen Antwort, in zufälliger Reihenfolge (sonst stünde die richtige immer vorn). */
export function choiceQuestion(text: string, correct: string, wrong: string[], random: () => number = Math.random): ImportedQuestion {
  return { text, kind: 'CHOICE', answers: shuffle([{ label: correct, correct: true }, ...wrong.map(label => ({ label, correct: false }))], random) }
}

/**
 * Liest Fragen aus `input`. Ist bei einer Frage nichts als richtig markiert, gilt mit `firstIsCorrect` die erste
 * Antwort als richtig („Frage / richtige Antwort / falsche Antworten“); ihre Antworten werden dann gemischt. Ohne
 * `firstIsCorrect` wird daraus eine Umfrage. Markierte Fragen behalten ihre Reihenfolge.
 */
export function parseQuestionText(input: string, { firstIsCorrect = true, random = Math.random }: { firstIsCorrect?: boolean; random?: () => number } = {}): ImportResult {
  const drafts: Draft[] = []
  const blocks = input.replace(/\r\n?/g, '\n').split(/\n\s*\n/)
    .map(block => block.split('\n').map(line => (line.includes('\t') ? line.replace(/\*\*|__/g, '') : plain(line))).filter(line => line.trim() && !/^[\s|:\-–=_*`]+$/.test(line)))
    .filter(block => block.length > 0)

  for (const lines of blocks) {
    const rows = lines.map(line => (SOLUTION.test(line) || ANSWER_MARKER.test(line.replace(QUESTION_NUMBER, '')) ? null : splitRow(line)))
    if (rows.every(row => row !== null)) {
      for (const [question, ...answers] of rows as string[][]) {
        // Kopfzeile einer Tabelle.
        if (/^(?:nr\.?|fragen?|questions?)$/i.test(question)) continue
        drafts.push({ text: question.replace(QUESTION_NUMBER, ''), answers: answers.map(readAnswer), solution: null })
      }
      continue
    }

    // Beginnt der Block mit Antworten, gehören sie zur vorigen Frage (Leerzeile zwischen Frage und Antworten).
    const previous = drafts.at(-1)
    let draft: Draft | null = previous && !previous.solution && (SOLUTION.test(lines[0]) || (previous.answers.length === 0 && ANSWER_MARKER.test(lines[0]) && !lines[0].endsWith('?'))) ? previous : null
    for (const line of lines) {
      const solution = SOLUTION.exec(line)
      if (solution && draft) {
        draft.solution = solution[1].trim()
        continue
      }
      const numbered = QUESTION_NUMBER.test(line)
      if (!draft || draft.solution || (numbered && draft.answers.length > 0 && line.endsWith('?'))) {
        draft = { text: line.replace(QUESTION_NUMBER, ''), answers: [], solution: null }
        drafts.push(draft)
      } else {
        draft.answers.push(readAnswer(line))
      }
    }
  }

  const result: ImportResult = { questions: [], skipped: [], shortened: false }
  const cut = (text: string, max: number) => {
    const flat = text.replace(/\s+/g, ' ').trim()
    if (flat.length > max) result.shortened = true
    return flat.slice(0, max).trim()
  }
  for (const draft of drafts) {
    applySolution(draft)
    const text = cut(draft.text, MAX_QUESTION_LENGTH)
    const seen = new Set<string>()
    let answers = draft.answers
      .map(a => ({ ...a, label: cut(a.label, MAX_ANSWER_LENGTH) }))
      .filter(a => a.label && !seen.has(a.label) && seen.add(a.label))
    if (!text) continue
    if (answers.length === 0) {
      result.skipped.push(text)
      continue
    }
    if (answers.length > MAX_ANSWERS) {
      // Zu viele: die richtigen behalten, von den falschen die ersten.
      result.shortened = true
      const keep = new Set([...answers].sort((a, b) => Number(b.correct) - Number(a.correct)).slice(0, MAX_ANSWERS))
      answers = answers.filter((a, i) => (!answers.some(x => x.correct) ? i < MAX_ANSWERS : keep.has(a)))
    }
    const correct = answers.filter(a => a.correct).length
    if (answers.length === 1 || (draft.answers.length === correct && draft.solution)) {
      result.questions.push({ text, kind: 'TEXT', answers: answers.map(a => ({ ...a, correct: true })) })
    } else if (correct === 0 && firstIsCorrect) {
      result.questions.push(choiceQuestion(text, answers[0].label, answers.slice(1).map(a => a.label), random))
    } else {
      result.questions.push({ text, kind: correct > 1 ? 'MULTI' : 'CHOICE', answers })
    }
  }
  return result
}
