import { describe, expect, it } from 'vitest'
import { parseQuestionText } from '../../app/lib/live-import'
import { quizTask, readQuizQuestions } from '../../app/lib/live-ai'

const parse = (text: string, firstIsCorrect = true) => parseQuestionText(text, { firstIsCorrect, random: () => 0 })
/** "Frage: *richtig, falsch" - gut lesbar vergleichen, Antworten sortiert. */
const sorted = (text: string, firstIsCorrect = true) =>
  parse(text, firstIsCorrect).questions.map(q => [q.kind, q.text, ...q.answers.map(a => (a.correct ? `*${a.label}` : a.label)).sort()])

describe('Fragen aus Text: eine Frage pro Zeile', () => {
  it('Frage / richtig / falsch, mit verschiedenen Trennzeichen', () => {
    for (const s of [' / ', ' | ', '|', ';', '\t']) {
      expect(sorted(`Hauptstadt von Frankreich?${s}Paris${s}Lyon${s}Nizza\n2. Größter Planet?${s}Jupiter${s}Mars`)).toEqual([
        ['CHOICE', 'Hauptstadt von Frankreich?', '*Paris', 'Lyon', 'Nizza'],
        ['CHOICE', 'Größter Planet?', '*Jupiter', 'Mars']
      ])
    }
  })

  it('mischt die Antworten, sonst stünde die richtige immer vorn', () => {
    expect(parse('A? / Eins / Zwei / Drei').questions[0].answers[0]).toEqual({ label: 'Zwei', correct: false })
    // Markierte behalten ihre Reihenfolge.
    expect(parse('A? / Eins / Zwei ✓ / Drei').questions[0].answers).toEqual([
      { label: 'Eins', correct: false }, { label: 'Zwei', correct: true }, { label: 'Drei', correct: false }
    ])
  })

  it('ohne "erste ist richtig" eine Umfrage in der eingegebenen Reihenfolge', () => {
    expect(parse('Pizza oder Pasta? / Pizza / Pasta', false).questions[0]).toEqual({
      text: 'Pizza oder Pasta?', kind: 'CHOICE', answers: [{ label: 'Pizza', correct: false }, { label: 'Pasta', correct: false }]
    })
  })

  it('Markdown-Tabelle mit Kopfzeile und Nummern, Frage mit nur einer Antwort zum Eintippen', () => {
    expect(sorted('| Nr | Frage | Richtig |\n|---|:---|---|\n| 1 | Autor von Faust? | Goethe |\n| 2 | Wer malte die Mona Lisa? | Leonardo |')).toEqual([
      ['TEXT', 'Autor von Faust?', '*Goethe'], ['TEXT', 'Wer malte die Mona Lisa?', '*Leonardo']
    ])
  })
})

describe('Fragen aus Text: Blöcke', () => {
  it('wie aus einem Chat: fett, A) bis D), Lösungszeile, Leerzeilen dazwischen', () => {
    const text = `Klar, hier sind deine Fragen:

**1. Hauptstadt von Frankreich?**
A) Lyon
B) Paris
C) Nizza
**Antwort: B**

### 2. Welche sind Primzahlen?

- a) 2
- b) 4
- c) 7

Richtige Antworten: A und C

3) Wer schrieb Faust?
Lösung: Goethe / Johann Wolfgang von Goethe`
    const result = parse(text)
    expect(result.questions).toEqual([
      { text: 'Hauptstadt von Frankreich?', kind: 'CHOICE', answers: [{ label: 'Lyon', correct: false }, { label: 'Paris', correct: true }, { label: 'Nizza', correct: false }] },
      { text: 'Welche sind Primzahlen?', kind: 'MULTI', answers: [{ label: '2', correct: true }, { label: '4', correct: false }, { label: '7', correct: true }] },
      { text: 'Wer schrieb Faust?', kind: 'TEXT', answers: [{ label: 'Goethe', correct: true }, { label: 'Johann Wolfgang von Goethe', correct: true }] }
    ])
    expect(result.skipped).toEqual(['Klar, hier sind deine Fragen:'])
  })

  it('erkennt Markierungen: Häkchen, [x], (richtig), Sternchen', () => {
    for (const mark of ['Paris ✓', 'Paris ✅', '- [x] Paris', 'Paris (richtig)', '*Paris', 'Paris*', 'B) Paris [korrekt]', '**B) Paris** ✔️']) {
      expect(sorted(`Hauptstadt?\n- [ ] Lyon\n${mark}\nNizza`), mark).toEqual([['CHOICE', 'Hauptstadt?', '*Paris', 'Lyon', 'Nizza']])
    }
  })

  it('ohne Markierung ist die erste Antwort die richtige; Lösung als Text; nummerierte Fragen ohne Leerzeile', () => {
    expect(sorted('Hauptstadt?\nParis\nLyon')).toEqual([['CHOICE', 'Hauptstadt?', '*Paris', 'Lyon']])
    expect(sorted('Hauptstadt?\nLyon\nParis\nAntwort: paris')).toEqual([['CHOICE', 'Hauptstadt?', '*Paris', 'Lyon']])
    expect(sorted('1. Eins?\nA) x\nB) y ✓\n2. Zwei?\nA) u ✓\nB) v')).toEqual([['CHOICE', 'Eins?', '*y', 'x'], ['CHOICE', 'Zwei?', '*u', 'v']])
  })

  it('hält die Grenzen ein und meldet es: höchstens 6 Antworten (die richtige bleibt), Längen, Doppelte', () => {
    const many = parse(`Viele?\n${Array.from({ length: 8 }, (_, i) => `- Antwort ${i + 1}${i === 7 ? ' ✓' : ''}`).join('\n')}`)
    expect(many.shortened).toBe(true)
    expect(many.questions[0].answers).toHaveLength(6)
    expect(many.questions[0].answers.at(-1)).toEqual({ label: 'Antwort 8', correct: true })
    const long = parse(`${'x'.repeat(300)}? / ${'y'.repeat(150)} / z / z`)
    expect(long.shortened).toBe(true)
    expect(long.questions[0].text).toHaveLength(200)
    expect(long.questions[0].answers.map(a => a.label.length).sort()).toEqual([1, 100])
    expect(parse('  \n\n').questions).toEqual([])
    expect(parse('Nur ein Satz').skipped).toEqual(['Nur ein Satz'])
  })
})

describe('Fragen von der KI', () => {
  it('schickt nur Thema, Anzahl und Schwierigkeit', () => {
    const task = quizTask({ topic: ' Das Jahr\n2026 ', count: 5, difficulty: 'leicht' })
    expect(task.input).toEqual([{ type: 'input_text', text: 'Thema: Das Jahr 2026\nAnzahl: 5\nSchwierigkeit: leicht' }])
  })

  it('liest die Antwort: gemischt, ohne Doppelte und Unbrauchbares, höchstens so viele wie gewünscht', () => {
    const good = { frage: 'Hauptstadt?', richtig: 'Paris', falsch: ['Lyon', 'paris', 'Lyon', 'Nizza', 'Lille', 'Metz'] }
    const questions = readQuizQuestions({ fragen: [good, good, { frage: 'Leer?', richtig: 'x', falsch: [] }, { ...good, frage: 'Zwei?' }, { ...good, frage: 'Drei?' }] }, 2, () => 0)!
    expect(questions.map(q => q.text)).toEqual(['Hauptstadt?', 'Zwei?'])
    expect(questions[0].answers.map(a => a.label)).toEqual(['Lyon', 'Nizza', 'Lille', 'Paris'])
    expect(questions[0].answers.filter(a => a.correct).map(a => a.label)).toEqual(['Paris'])
    expect(readQuizQuestions({ fragen: [{ frage: 1 }] }, 2)).toBeNull()
    expect(readQuizQuestions('x', 2)).toBeNull()
  })
})
