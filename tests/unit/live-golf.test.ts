import { describe, expect, it } from 'vitest'
import { cleanSuggestion, GUESS_MIN_ANSWERS, guessPoints, guessResult, isCorrectResponse, isSettled } from '../../app/lib/live'

// Live-Runden, Minigolf (Frageart GUESS): Punkte = Abstand der Schätzung zur Zahl der Ja-Stimmen, Ja-Zahl erst nach der Auflösung.
const revealed = { phase: 'REVEAL' as const, currentIndex: 0 }
const answers = (...values: number[]) => values.map((numberValue, i) => ({ playerId: `p${i}`, numberValue }))

describe('guessResult', () => {
  it('Punkte sind der Abstand nach oben wie nach unten, ohne Antwort schlechteste + 1', () => {
    const result = guessResult({ position: 0, yesCount: 5 }, answers(5, 7, 1), revealed)
    expect(result).toMatchObject({ yes: 5, answered: 3, missed: 5 })
    expect(['p0', 'p1', 'p2', 'zuspaet'].map(id => guessPoints(result, id))).toEqual([0, 2, 4, 5])
  })
  it('ohne Antwort kostet auch dann etwas, wenn alle genau getroffen haben', () => {
    expect(guessPoints(guessResult({ position: 0, yesCount: 2 }, answers(2, 2, 2), revealed), 'weg')).toBe(1)
  })
  it('unter 3 Antworten kein Ergebnis und keine Punkte', () => {
    expect(GUESS_MIN_ANSWERS).toBe(3)
    const result = guessResult({ position: 0, yesCount: 2 }, answers(2, 1), revealed)
    expect(result).toMatchObject({ yes: null, missed: 0 })
    expect(guessPoints(result, 'p1')).toBeNull()
    expect(guessPoints(result, 'weg')).toBeNull()
  })
  it('gibt vor der Auflösung nichts heraus', () => {
    expect(guessResult({ position: 0, yesCount: 2 }, answers(1, 2, 3), { phase: 'QUESTION', currentIndex: 0 })).toBeNull()
    expect(guessResult({ position: 1, yesCount: 0 }, [], revealed)).toBeNull()
  })
})

it('isSettled: nur gestellte und aufgelöste Fragen, auch nach vorzeitigem Beenden', () => {
  expect(isSettled({ position: 0 }, { phase: 'QUESTION', currentIndex: 1 })).toBe(true)
  expect(isSettled({ position: 1 }, { phase: 'QUESTION', currentIndex: 1 })).toBe(false)
  expect(isSettled({ position: 1 }, { phase: 'FINISHED', currentIndex: 1 })).toBe(true)
  expect(isSettled({ position: 2 }, { phase: 'FINISHED', currentIndex: 1 })).toBe(false)
  expect(isSettled({ position: 0 }, { phase: 'LOBBY', currentIndex: -1 })).toBe(false)
})

it('GUESS kennt kein Richtig', () => {
  const q = { kind: 'GUESS' as const, target: null, tolerance: null, answers: [] }
  expect(isCorrectResponse(q, { answerId: null, choices: null, numberValue: 5, text: null, judgedCorrect: null })).toBe(false)
})

it('cleanSuggestion: eine Zeile, ohne Steuerzeichen, höchstens so lang wie eine Frage', () => {
  expect(cleanSuggestion('  Wer war\n schon​ mal\tin Rom? ')).toBe('Wer war schon mal in Rom?')
  expect(cleanSuggestion(' \n​ ')).toBeNull()
  expect(cleanSuggestion('x'.repeat(500))).toHaveLength(200)
})
