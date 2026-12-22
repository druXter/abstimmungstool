// app/lib/live-ai.ts
//
// KI-Vorschläge für Quizfragen einer Live-Runde (README „Live-Runden“, Fragen von der KI): Aufgabe für askAi
// (suite-kit) bauen und die Antwort lesen. Rein (Unit-Tests); den Aufruf macht suggestLiveQuestions in
// app/live-actions.ts. An OpenAI gehen nur Thema, Anzahl und Schwierigkeit - nichts über Runde oder Teilnehmende.
// Die Vorschläge landen im Editor zum Prüfen, gespeichert wird erst mit der Runde.

import type { AiTask } from 'suite-kit'
import { choiceQuestion, type ImportedQuestion } from './live-import'

export const AI_MAX_TOPIC_LENGTH = 200
export const AI_MAX_QUESTIONS = 20
export const AI_DIFFICULTIES = ['leicht', 'mittel', 'schwer'] as const
export type AiDifficulty = (typeof AI_DIFFICULTIES)[number]

const MAX_QUESTION_LENGTH = 200
const MAX_ANSWER_LENGTH = 100
const WRONG_ANSWERS = 3

const INSTRUCTIONS = [
  'Du schreibst Fragen für ein Quiz im Raum, das alle gleichzeitig auf dem Handy beantworten (wie Kahoot).',
  'Zum genannten Thema genau die gewünschte Anzahl Fragen in der gewünschten Schwierigkeit. Je Frage: "frage"',
  '(eindeutig, höchstens 120 Zeichen), "richtig" (die eine richtige Antwort, höchstens 60 Zeichen) und "falsch"',
  `(genau ${WRONG_ANSWERS} falsche, aber plausible Antworten in ähnlicher Länge und Form). Nur Fragen, bei denen du die`,
  'Antwort sicher weißt und die sich nicht seit deinem Wissensstand geändert haben kann; keine zwei Fragen zum selben',
  'Fakt, keine Antwort schon in der Frage verraten, nichts Beleidigendes und keine Fragen über Privatpersonen.',
  'Schreibe auf Deutsch, außer das Thema verlangt ausdrücklich eine andere Sprache.'
].join(' ')

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['fragen'],
  properties: {
    fragen: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['frage', 'richtig', 'falsch'],
        properties: { frage: { type: 'string' }, richtig: { type: 'string' }, falsch: { type: 'array', items: { type: 'string' } } }
      }
    }
  }
}

const oneLine = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max).trim()

/** Aufgabe für askAi. */
export function quizTask({ topic, count, difficulty }: { topic: string; count: number; difficulty: AiDifficulty }): AiTask {
  return {
    instructions: INSTRUCTIONS,
    input: [{ type: 'input_text', text: `Thema: ${oneLine(topic, AI_MAX_TOPIC_LENGTH)}\nAnzahl: ${count}\nSchwierigkeit: ${difficulty}` }],
    schemaName: 'quizfragen',
    schema: SCHEMA,
    maxOutputTokens: 5000
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/**
 * Antwort der KI lesen (JSON aus askAi): höchstens `count` Fragen, Texte gekürzt, doppelte Fragen und Antworten sowie
 * Fragen ohne falsche Antwort weg, Antworten gemischt. null, wenn sie nicht zum Schema passt.
 */
export function readQuizQuestions(value: unknown, count: number, random: () => number = Math.random): ImportedQuestion[] | null {
  if (!isRecord(value) || !Array.isArray(value.fragen)) return null
  const questions: ImportedQuestion[] = []
  const seen = new Set<string>()
  for (const entry of value.fragen) {
    if (!isRecord(entry) || typeof entry.frage !== 'string' || typeof entry.richtig !== 'string' || !Array.isArray(entry.falsch)) return null
    const text = oneLine(entry.frage, MAX_QUESTION_LENGTH)
    const correct = oneLine(entry.richtig, MAX_ANSWER_LENGTH)
    const wrong = [...new Set(entry.falsch.filter((w): w is string => typeof w === 'string').map(w => oneLine(w, MAX_ANSWER_LENGTH)))]
      .filter(label => label && label.toLowerCase() !== correct.toLowerCase())
      .slice(0, WRONG_ANSWERS)
    if (!text || !correct || wrong.length === 0 || seen.has(text.toLowerCase())) continue
    seen.add(text.toLowerCase())
    questions.push(choiceQuestion(text, correct, wrong, random))
  }
  return questions.slice(0, count)
}
