import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { EventEmitter } from 'node:events'
import type { LivePhase, LiveQuestionKind } from '@prisma/client'
import { prisma } from './prisma'
import type { CurrentUser } from './auth'

/**
 * Live-Runden wie bei Kahoot (siehe schema.prisma LiveSession und README "Live-Runden"):
 * Zustandsautomat, Punkte, Ansichten für Leinwand und Teilnehmende und das Signal, mit dem
 * das Long-Polling (app/api/live/[id]/route.ts) sofort von einer Änderung erfährt.
 */

export const MAX_QUESTIONS = 50
export const MIN_ANSWERS = 2
export const MAX_ANSWERS = 6
export const MAX_QUESTION_LENGTH = 200
export const MAX_ANSWER_LENGTH = 100
/** Wortwolke: so lang darf ein Beitrag sein. */
export const MAX_WORD_LENGTH = 40
export const LIVE_QUESTION_KINDS: readonly LiveQuestionKind[] = ['CHOICE', 'MULTI', 'RANKING', 'ESTIMATE', 'WORDCLOUD', 'TEXT', 'GUESS']
/** Namen der Fragearten für Verwaltungsseite und CSV-Export. */
export const LIVE_KIND_LABELS: Record<LiveQuestionKind, string> = {
  CHOICE: 'Auswahl', MULTI: 'Mehrfachauswahl', RANKING: 'Rangfolge', ESTIMATE: 'Schätzfrage', WORDCLOUD: 'Wortwolke', TEXT: 'Freitext', GUESS: 'Ja/Nein mit Schätzung'
}
export const MAX_NICKNAME_LENGTH = 24
/** Team-Modus: "Wer spielt mit?" */
export const MAX_MEMBERS_LENGTH = 120
export const MAX_PLAYERS = 500
/** Ja/Nein mit Schätzung: Unter so vielen Antworten kein Ergebnis und keine Wertung - sonst wäre klar, wer was gesagt hat. */
export const GUESS_MIN_ANSWERS = 3
/** Zeitlimit einer Frage aus der Warteliste, wenn die Runde noch keine Ja/Nein-Frage hat (wie im Editor). */
const GUESS_TIME_LIMIT = 30
/** Warteliste: so viele Vorschläge dürfen pro Person bzw. insgesamt gleichzeitig warten. */
export const MAX_SUGGESTIONS_PER_PLAYER = 3
export const MAX_SUGGESTIONS = 100
/** Auswahl beim Anlegen, in Sekunden. 0 = ohne Zeitlimit. */
export const TIME_LIMITS = [5, 10, 20, 30, 60, 90, 120, 240] as const
export const DEFAULT_TIME_LIMIT = 20
/** Antworten, die kurz nach Ablauf eintreffen (Netzlaufzeit), zählen noch. */
export const ANSWER_GRACE_MS = 1000

/**
 * owner:     alles (präsentieren, bearbeiten, neu starten, exportieren, löschen, teilen)
 * moderator: per LiveAccess geteilt - alles außer löschen und weiter teilen (wie bei Abstimmungen)
 */
export type LiveLevel = 'owner' | 'moderator'

/** DIE Berechtigungsprüfung für Live-Runden - jede Seite, jede Action und das Long-Polling gehen hierüber. */
export async function getLiveLevel(user: CurrentUser | null, session: { id: string; ownerId: string }): Promise<LiveLevel | null> {
  if (!user) return null
  if (user.role === 'ADMIN' || user.id === session.ownerId) return 'owner'
  const access = await prisma.liveAccess.findUnique({ where: { sessionId_userId: { sessionId: session.id, userId: user.id } }, select: { id: true } })
  return access ? 'moderator' : null
}

/**
 * Bildschirm-Link (schema.prisma LiveSession.screenKey): Stimmt `given` mit dem gespeicherten Schlüssel überein? Sieht
 * dasselbe wie die Leinwand, darf aber nichts steuern - jede Action geht weiter über getLiveLevel.
 */
export function screenKeyMatches(stored: string | null, given: unknown): boolean {
  if (!stored || typeof given !== 'string') return false
  const a = Buffer.from(stored)
  const b = Buffer.from(given)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Was eine Frage für die Auswertung braucht. */
export type QuestionLike = { kind: LiveQuestionKind; target: number | null; answers: { isCorrect: boolean }[] }

/** Quizfrage = es gibt eine richtige Lösung und damit Punkte (Wortwolken nie; Freitext mit eingetragener Antwort; GUESS immer, nach Minigolf). */
export function isQuiz(q: QuestionLike): boolean {
  if (q.kind === 'WORDCLOUD') return false
  if (q.kind === 'GUESS') return true
  if (q.kind === 'ESTIMATE') return q.target !== null
  if (q.kind === 'RANKING') return q.answers.length > 0 && q.answers.every(a => a.isCorrect)
  return q.answers.some(a => a.isCorrect)
}

/**
 * Rangfolge: in welcher Reihenfolge Leinwand und Handys die Antworten zeigen. Als Umfrage wie angelegt; als Quiz
 * gemischt - fest je Frage (alle sehen dieselbe Reihenfolge, Farben und Formen passen zusammen) und nie schon die
 * Lösung. Die Antworten kommen nach Position sortiert.
 */
export function rankingOrder<T extends { id: string; isCorrect: boolean }>(q: { id: string; kind: LiveQuestionKind; target: number | null; answers: T[] }): T[] {
  if (q.kind !== 'RANKING' || !isQuiz(q) || q.answers.length < 2) return q.answers
  const weight = (a: T) => createHash('sha1').update(`${q.id}:${a.id}`).digest('hex')
  const mixed = [...q.answers].sort((a, b) => (weight(a) < weight(b) ? -1 : 1))
  return mixed.every((a, i) => a.id === q.answers[i].id) ? [...mixed.slice(1), mixed[0]] : mixed
}

/** Toleranz einer Schätzfrage: eingestellt, sonst 10 % des richtigen Werts (bei 0: 1). */
export function estimateTolerance(target: number, tolerance: number | null): number {
  if (tolerance !== null && tolerance > 0) return tolerance
  return target === 0 ? 1 : Math.abs(target) * 0.1
}

/**
 * Schätzfrage: genau getroffen = 1000, am Rand der Toleranz 500, außerhalb 0 - dieselbe Spanne wie
 * bei den anderen Quizfragen, aber nach Nähe statt Schnelligkeit.
 */
export function estimatePoints(value: number, target: number, tolerance: number | null): number {
  const tol = estimateTolerance(target, tolerance)
  const distance = Math.abs(value - target)
  if (distance > tol) return 0
  return Math.round(1000 * (1 - distance / tol / 2))
}

// Bild aufdecken: Kacheln und Reihenfolge rechnet ./live-reveal (auch im Browser gebraucht).

/**
 * Ob Teilnehmende das Bild einer Frage schon sehen dürfen: Aufdeck-Bilder erst ab der Auflösung
 * (sonst ließe es sich auf dem Handy oder über die Bild-Adresse vorab ganz ansehen).
 */
export function imageVisibleToPlayers(
  question: { position: number; imageReveal: boolean },
  session: { phase: LivePhase; currentIndex: number }
): boolean {
  if (!question.imageReveal || session.phase === 'FINISHED') return true
  if (question.position !== session.currentIndex) return question.position < session.currentIndex
  return session.phase === 'REVEAL' || session.phase === 'LEADERBOARD'
}

/** Wortwolke: Beitrag bereinigen wie einen Spitznamen; Schlüssel zum Zählen/Ausblenden ist klein geschrieben. */
export function cleanWord(input: string): { text: string; key: string } | null {
  const text = input.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_WORD_LENGTH)
  return text ? { text, key: text.toLocaleLowerCase('de-DE') } : null
}

/**
 * Freitext: Schlüssel zum Vergleichen und Zusammenfassen - klein, ohne Akzente/Umlaut-Punkte, ß = ss,
 * Satzzeichen als Leerraum ("Goethe!" = "goethe", "Müller" = "muller").
 */
export function answerKey(text: string): string {
  const key = text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('de-DE').replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  // Nur Satzzeichen/Emoji: dann eben wörtlich, sonst fiele alles auf denselben leeren Schlüssel.
  return key || text.toLocaleLowerCase('de-DE')
}

/** Freitext-Antwort bereinigen; Schlüssel siehe answerKey. Leer -> null. */
export function cleanTextAnswer(input: string): { text: string; key: string } | null {
  const text = input.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_ANSWER_LENGTH)
  return text ? { text, key: answerKey(text) } : null
}

/** Tippfehler zählen: einfügen, löschen, ersetzen und zwei Nachbarn vertauschen kosten je 1. */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

/**
 * Ob eine Freitext-Antwort zu einer der richtigen passt: gleicher Schlüssel (answerKey), Leerzeichen
 * egal ("Eiffel Turm" = "Eiffelturm"), dazu kleine Tippfehler - ab 5 Zeichen einer, ab 9 zwei.
 */
export function textMatches(given: string, accepted: string[]): boolean {
  const compact = (s: string) => answerKey(s).replace(/ /g, '')
  const mine = compact(given)
  return accepted.some(label => {
    const target = compact(label)
    if (!target) return false
    const allowed = target.length >= 9 ? 2 : target.length >= 5 ? 1 : 0
    return mine === target || (allowed > 0 && Math.abs(mine.length - target.length) <= allowed && editDistance(mine, target) <= allowed)
  })
}

/** Kahoot-Formel: richtig = 1000 bei sofortiger Antwort, linear bis 500 bei Zeitablauf; ohne Zeitlimit 1000. */
export function pointsFor(correct: boolean, elapsedMs: number, timeLimit: number | null): number {
  if (!correct) return 0
  if (!timeLimit) return 1000
  const share = Math.min(Math.max(elapsedMs / (timeLimit * 1000), 0), 1)
  return Math.round(1000 * (1 - share / 2))
}

export function nicknameKey(nickname: string): string {
  return nickname.toLocaleLowerCase('de-DE')
}

/** Spitzname bereinigen: Steuerzeichen raus, Leerraum zusammenfassen, Länge begrenzen. Leer -> null. */
export function cleanNickname(input: string): string | null {
  const name = input.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim()
  return name === '' ? null : name.slice(0, MAX_NICKNAME_LENGTH)
}

/** Team-Modus, "Wer spielt mit?" (LivePlayer.members): wie Spitznamen bereinigt, nur länger. Leer -> null. */
export function cleanMembers(input: string): string | null {
  const members = input.replace(/[\r\n\t]+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim()
  return members === '' ? null : members.slice(0, MAX_MEMBERS_LENGTH).trim()
}

/** Vorschlag für die Warteliste: eine Zeile, bereinigt wie ein Spitzname, so lang wie eine Frage. Leer -> null. */
export function cleanSuggestion(input: string): string | null {
  const text = input.replace(/[\r\n\t]+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim()
  return text === '' ? null : text.slice(0, MAX_QUESTION_LENGTH).trim()
}

// ---------------------------------------------------------------------------------------
// Signal für das Long-Polling. Liegt an globalThis, weil Next.js Route Handler und Server
// Actions in getrennte Bundles packt - ein Modul-Singleton gäbe es sonst mehrfach. Wirkt nur
// innerhalb eines Prozesses (so läuft das Tool, siehe Dockerfile); bei mehreren Prozessen
// prüft das Long-Polling ohnehin regelmäßig selbst nach (POLL_FALLBACK_MS im Route Handler).

const SIGNAL_KEY = Symbol.for('abstimmungstool.live-signal')
const globalWithSignal = globalThis as typeof globalThis & { [SIGNAL_KEY]?: EventEmitter }
const signal = (globalWithSignal[SIGNAL_KEY] ??= new EventEmitter().setMaxListeners(0))

/**
 * 'state': Zustandswechsel (neue Frage, Auflösung, entfernt …) - weckt alle Ansichten.
 * 'activity': jemand ist beigetreten oder hat geantwortet - weckt nur die Leinwand. Sonst würde
 * jede einzelne Antwort alle Handys im Raum neu abfragen lassen.
 */
export function notifyLive(sessionId: string, kind: 'state' | 'activity' = 'state'): void {
  signal.emit(kind === 'state' ? sessionId : `${sessionId}:activity`)
}

/**
 * Horcht ab SOFORT auf Änderungen an der Runde; `wait(ms)` wartet dann höchstens `ms` (oder bis die Anfrage
 * abbricht) - und kehrt sofort zurück, wenn seit dem Anmelden schon etwas passiert ist. Deshalb VOR dem Laden der
 * Ansicht anmelden: Kommt das Signal, während die Ansicht noch geladen wird, ginge es sonst verloren, und die Anfrage
 * merkte die Änderung erst beim nächsten Nachsehen (POLL_FALLBACK_MS in app/api/live/[id]/route.ts).
 * `cancel()` meldet ab, ohne zu warten.
 */
export function listenForLive(sessionId: string, opts: { activity: boolean; abort?: AbortSignal }): { wait: (ms: number) => Promise<void>; cancel: () => void } {
  const events = opts.activity ? [sessionId, `${sessionId}:activity`] : [sessionId]
  let fired = false
  let wake: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const onEvent = () => {
    fired = true
    wake?.()
  }
  const cancel = () => {
    clearTimeout(timer)
    for (const event of events) signal.off(event, onEvent)
    opts.abort?.removeEventListener('abort', onEvent)
  }
  for (const event of events) signal.on(event, onEvent)
  opts.abort?.addEventListener('abort', onEvent)
  return {
    cancel,
    wait: ms => new Promise(resolve => {
      wake = () => {
        cancel()
        resolve()
      }
      if (fired || opts.abort?.aborted) return wake()
      timer = setTimeout(wake, Math.max(ms, 0))
    })
  }
}

// ---------------------------------------------------------------------------------------
// PIN

/** Neue, freie 6-stellige PIN (ohne führende Null, damit sie sich gut vorlesen lässt). */
export async function freePin(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const pin = String(randomInt(100_000, 1_000_000))
    if (!(await prisma.liveSession.findUnique({ where: { pin }, select: { id: true } }))) return pin
  }
  throw new Error('Keine freie PIN gefunden')
}

/** Laufende Runden ohne PIN (nach "Neu starten" oder vom Cleanup freigegeben) bekommen eine neue. */
export async function ensurePin(session: { id: string; pin: string | null; phase: LivePhase }): Promise<string | null> {
  if (session.pin || session.phase === 'FINISHED') return session.pin
  const pin = await freePin()
  await prisma.liveSession.updateMany({ where: { id: session.id, pin: null }, data: { pin, version: { increment: 1 } } })
  return (await prisma.liveSession.findUnique({ where: { id: session.id }, select: { pin: true } }))?.pin ?? null
}

// ---------------------------------------------------------------------------------------
// Zustandsautomat

/**
 * Schließt die aktuelle Frage, wenn ihre Zeit um ist oder alle geantwortet haben (QUESTION ->
 * REVEAL). Bedingtes Update: Gleichzeitige Aufrufe (Long-Polling vieler Geräte, die letzte
 * Antwort) lösen nur einmal aus.
 */
export async function settleQuestion(sessionId: string): Promise<void> {
  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    select: { phase: true, version: true, currentIndex: true, questionEndsAt: true }
  })
  if (!session || session.phase !== 'QUESTION') return

  let due = session.questionEndsAt !== null && Date.now() > session.questionEndsAt.getTime() + ANSWER_GRACE_MS
  if (!due) {
    const [players, answered] = await Promise.all([
      prisma.livePlayer.count({ where: { sessionId } }),
      prisma.liveResponse.count({ where: { question: { sessionId, position: session.currentIndex } } })
    ])
    due = players > 0 && answered >= players
  }
  if (!due) return

  const { count } = await prisma.liveSession.updateMany({
    where: { id: sessionId, phase: 'QUESTION', version: session.version },
    data: { phase: 'REVEAL', version: { increment: 1 } }
  })
  if (count > 0) notifyLive(sessionId)
}

export const LIVE_CONTROLS = ['next', 'finish', 'lock', 'unlock', 'uncover', 'suggestOn', 'suggestOff'] as const
export type LiveControl = (typeof LIVE_CONTROLS)[number]

/**
 * Schaltet die Runde weiter (nur Verwaltung, Berechtigung prüft der Aufrufer). `version` ist der
 * Stand, den die Leinwand gesehen hat - ein doppelter Klick oder zwei Leinwände schalten so nicht
 * zweimal weiter. Gibt false zurück, wenn sich inzwischen etwas geändert hat.
 *
 * 'uncover' deckt bei einer Frage mit Aufdeck-Bild ein weiteres Stück auf. 'suggestOn'/'suggestOff' öffnet und schließt
 * die Warteliste einer Minigolf-Runde für neue Vorschläge.
 *
 * LOBBY -> Frage 1 -> (Zeitablauf/alle/Knopf) REVEAL -> [LEADERBOARD nach Quizfragen] -> Frage 2 … -> FINISHED
 */
export async function controlLive(sessionId: string, op: LiveControl, version: number): Promise<boolean> {
  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    include: { questions: { orderBy: { position: 'asc' }, include: { answers: { select: { isCorrect: true } } } } }
  })
  if (!session || session.version !== version) return false
  // Nach Quizfragen kommt die Rangliste, nach Umfragen und Wortwolken direkt die nächste Frage.

  const now = new Date()
  const guard = { id: sessionId, version }
  const finish = { phase: 'FINISHED' as const, pin: null, finishedAt: now, questionEndsAt: null }
  let data: Parameters<typeof prisma.liveSession.updateMany>[0]['data']

  if (op === 'lock' || op === 'unlock') {
    data = { joinLocked: op === 'lock' }
  } else if (op === 'suggestOn' || op === 'suggestOff') {
    if (!session.golf || session.phase === 'FINISHED') return false
    data = { suggestOpen: op === 'suggestOn' }
  } else if (op === 'uncover') {
    // Bild aufdecken: ein Stück mehr, nur während einer Frage mit Aufdeck-Bild.
    const current = session.questions[session.currentIndex]
    if (session.phase !== 'QUESTION' || !current?.imageReveal || !current.imageId) return false
    data = { revealSteps: { increment: 1 } }
  } else if (op === 'finish') {
    if (session.phase === 'FINISHED') return false
    data = finish
  } else {
    const startQuestion = (index: number) => {
      const question = session.questions[index]
      if (!question) return finish
      return {
        phase: 'QUESTION' as const,
        currentIndex: index,
        questionStartedAt: now,
        questionEndsAt: question.timeLimit ? new Date(now.getTime() + question.timeLimit * 1000) : null,
        revealSteps: 0,
        ...(session.startedAt ? {} : { startedAt: now })
      }
    }
    const current = session.questions[session.currentIndex]
    switch (session.phase) {
      case 'LOBBY':
        if (session.questions.length === 0) return false
        data = startQuestion(0)
        break
      case 'QUESTION':
        data = { phase: 'REVEAL' }
        break
      case 'REVEAL':
        data = current && isQuiz(current) ? { phase: 'LEADERBOARD' } : startQuestion(session.currentIndex + 1)
        break
      case 'LEADERBOARD':
        data = startQuestion(session.currentIndex + 1)
        break
      default:
        return false
    }
  }

  const { count } = await prisma.liveSession.updateMany({ where: guard, data: { ...data, version: { increment: 1 } } })
  // Nicht gespielte Vorschläge verschwinden mit dem Ende - an ihnen hinge sonst dauerhaft, von wem sie sind.
  if (count > 0 && data === finish) await prisma.liveSuggestion.deleteMany({ where: { sessionId } })
  if (count > 0) notifyLive(sessionId)
  return count > 0
}

export type TakeResult = 'ok' | 'gone' | 'full'

/**
 * Übernimmt einen Vorschlag aus der Warteliste als GUESS-Frage, direkt nach der aktuellen Frage (`next`) oder ans Ende
 * (Berechtigung prüft der Aufrufer). Gestellte Fragen verschieben sich nie. Der Vorschlag wird dabei gelöscht, von wem
 * er kam, ist danach nirgends mehr gespeichert. Das Zeitlimit kommt von der letzten Ja/Nein-Frage der Runde.
 */
export async function takeSuggestion(sessionId: string, suggestionId: string, next: boolean): Promise<TakeResult> {
  const result = await prisma.$transaction(async (tx): Promise<TakeResult> => {
    // Zuerst die neue Version: Schaltet gleichzeitig jemand weiter (controlLive), scheitert das an der alten Version,
    // statt mit verschobenen Fragen zu rechnen.
    const { count } = await tx.liveSession.updateMany({
      where: { id: sessionId, golf: true, phase: { not: 'FINISHED' } }, data: { version: { increment: 1 } }
    })
    const suggestion = count > 0 ? await tx.liveSuggestion.findFirst({ where: { id: suggestionId, sessionId } }) : null
    if (!suggestion) return 'gone'
    const { currentIndex, questions } = await tx.liveSession.findUniqueOrThrow({
      where: { id: sessionId },
      select: { currentIndex: true, questions: { orderBy: { position: 'asc' }, select: { id: true, position: true, kind: true, timeLimit: true } } }
    })
    if (questions.length >= MAX_QUESTIONS) return 'full'

    const position = next ? currentIndex + 1 : questions.length
    // Von hinten her, sonst stoßen die Positionen aneinander (@@unique([sessionId, position])).
    for (const q of questions.filter(q => q.position >= position).reverse()) {
      await tx.liveQuestion.update({ where: { id: q.id }, data: { position: q.position + 1 } })
    }
    const model = questions.findLast(q => q.kind === 'GUESS')
    await tx.liveQuestion.create({
      data: { sessionId, position, text: suggestion.text, kind: 'GUESS', timeLimit: model ? model.timeLimit : GUESS_TIME_LIMIT }
    })
    await tx.liveSuggestion.delete({ where: { id: suggestion.id } })
    return 'ok'
  })
  notifyLive(sessionId)
  return result
}

// ---------------------------------------------------------------------------------------
// Minigolf: Ja/Nein mit Schätzung (GUESS)

type GuessQuestion = { position: number; yesCount: number }
type GuessResponse = { playerId: string; numberValue: number | null }
type SessionState = { phase: LivePhase; currentIndex: number }

/**
 * Ob eine Frage gestellt und aufgelöst ist. Vorher darf niemand die Ja-Zahl sehen, auch die Verwaltung nicht: Wer sie
 * beim Eintreffen der Antworten beobachtet, wüsste, wer gerade Ja gesagt hat.
 */
export function isSettled(question: { position: number }, session: SessionState): boolean {
  return question.position < session.currentIndex || (question.position === session.currentIndex && session.phase !== 'QUESTION')
}

export type GuessResult = {
  /** Ja-Stimmen, null = zu wenige Antworten (GUESS_MIN_ANSWERS): kein Ergebnis, keine Punkte. */
  yes: number | null
  answered: number
  /** Punkte je Person: so weit lag die Schätzung daneben. */
  points: Map<string, number>
  /** Punkte ohne Antwort (auch für später Dazugekommene): schlechteste Schätzung + 1, damit Nichtstun nie gewinnt. */
  missed: number
}

/** Auswertung einer Frage "Ja/Nein mit Schätzung" - die EINZIGE Stelle, die yesCount herausgibt. Vor der Auflösung null. */
export function guessResult(question: GuessQuestion, responses: GuessResponse[], session: SessionState): GuessResult | null {
  if (!isSettled(question, session)) return null
  const answered = responses.length
  if (answered < GUESS_MIN_ANSWERS) return { yes: null, answered, points: new Map(), missed: 0 }
  const points = new Map(responses.map(r => [r.playerId, Math.abs((r.numberValue ?? 0) - question.yesCount)]))
  return { yes: question.yesCount, answered, points, missed: Math.max(...points.values()) + 1 }
}

/** Punkte einer Person für eine Frage, null = Frage nicht gewertet. */
export function guessPoints(result: GuessResult | null, playerId: string): number | null {
  if (!result || result.yes === null) return null
  return result.points.get(playerId) ?? result.missed
}

/** Minigolf-Punktestand je Person über alle aufgelösten Fragen. */
async function golfScores(sessionId: string, playerIds: string[]): Promise<Map<string, number>> {
  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    select: {
      phase: true, currentIndex: true,
      questions: { where: { kind: 'GUESS' }, select: { position: true, yesCount: true, responses: { select: { playerId: true, numberValue: true } } } }
    }
  })
  const results = session?.questions.map(q => guessResult(q, q.responses, session)) ?? []
  return new Map(playerIds.map(id => [id, results.reduce((sum, r) => sum + (guessPoints(r, id) ?? 0), 0)]))
}

// ---------------------------------------------------------------------------------------
// Punktestand

export type Standing = { playerId: string; nickname: string; members: string | null; score: number; rank: number }

/** Alle Teilnehmenden nach Punkten, gleiche Punkte = gleicher Platz (1, 1, 3). `golf`: die wenigsten Punkte vorn. */
export async function standings(sessionId: string, golf: boolean): Promise<Standing[]> {
  const [players, sums] = await Promise.all([
    prisma.livePlayer.findMany({ where: { sessionId }, select: { id: true, nickname: true, members: true }, orderBy: { createdAt: 'asc' } }),
    golf ? [] : prisma.liveResponse.groupBy({ by: ['playerId'], where: { player: { sessionId } }, _sum: { points: true } })
  ])
  const score = golf
    ? await golfScores(sessionId, players.map(p => p.id))
    : new Map(sums.map(s => [s.playerId, s._sum.points ?? 0]))
  const sorted = players
    .map(p => ({ playerId: p.id, nickname: p.nickname, members: p.members, score: score.get(p.id) ?? 0 }))
    .sort((a, b) => (golf ? a.score - b.score : b.score - a.score))
  return sorted.map(row => ({ ...row, rank: sorted.findIndex(other => other.score === row.score) + 1 }))
}

// ---------------------------------------------------------------------------------------
// Antworten auswerten (gemeinsam für Ansicht, Verwaltungsseite und CSV-Export)

export type ResponseLike = {
  playerId: string
  answerId: string | null
  choices: string | null
  numberValue: number | null
  text: string | null
  textKey: string | null
  hidden: boolean
  judgedCorrect: boolean | null
  points: number
}

/** Die gewählten Antwort-IDs einer Antwort (CHOICE: eine, MULTI: mehrere, RANKING: alle in der gewählten Reihenfolge). */
export function chosenIds(r: Pick<ResponseLike, 'answerId' | 'choices'>): string[] {
  if (r.answerId) return [r.answerId]
  if (!r.choices) return []
  try {
    const ids: unknown = JSON.parse(r.choices)
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Wie oft jede Antwort gewählt wurde (bei Mehrfachauswahl zählt jede gewählte Antwort). */
export function answerCounts(responses: Pick<ResponseLike, 'answerId' | 'choices'>[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const r of responses) for (const id of chosenIds(r)) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
}

export type EstimateStats = { count: number; min: number; max: number; median: number; mean: number }

export function estimateStats(values: number[]): EstimateStats | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  const mean = sorted.reduce((sum, v) => sum + v, 0) / sorted.length
  return { count: sorted.length, min: sorted[0], max: sorted[sorted.length - 1], median, mean }
}

export type RankingRow = {
  id: string
  label: string
  /** Borda wie bei Abstimmungen (app/lib/results.ts): Platz 1 von n Antworten bringt n - 1 Punkte, Platz 2 n - 2 usw. */
  points: number
  /** Durchschnittlicher Platz (1 = vorn), null ohne gültige Antwort. */
  averageRank: number | null
  /** Wie oft auf Platz 1. */
  first: number
}

/** Ob eine Rangfolge vollständig ist: jede Antwort genau einmal. */
export function isFullRanking(ids: string[], answers: { id: string }[]): boolean {
  return ids.length === answers.length && new Set(ids).size === ids.length && answers.every(a => ids.includes(a.id))
}

/** Gemeinsame Rangfolge nach Borda, beste zuerst (bei Gleichstand nach Durchschnittsplatz, dann wie angelegt). */
export function rankingResult(answers: { id: string; label: string }[], responses: Pick<ResponseLike, 'answerId' | 'choices'>[]): RankingRow[] {
  const n = answers.length
  const rows = new Map(answers.map(a => [a.id, { id: a.id, label: a.label, points: 0, rankSum: 0, first: 0 }]))
  let counted = 0
  for (const r of responses) {
    const ids = chosenIds(r)
    if (!isFullRanking(ids, answers)) continue
    counted++
    ids.forEach((id, place) => {
      const row = rows.get(id)!
      row.points += n - 1 - place
      row.rankSum += place + 1
      if (place === 0) row.first++
    })
  }
  return answers
    .map((a, position) => ({ position, ...rows.get(a.id)! }))
    .sort((a, b) => b.points - a.points || a.rankSum - b.rankSum || a.position - b.position)
    .map(({ id, label, points, rankSum, first }) => ({ id, label, points, first, averageRank: counted ? rankSum / counted : null }))
}

export type WordCount = { key: string; text: string; count: number }

/** Wortwolke: Beiträge nach Schlüssel zusammengefasst (Schreibweise des ersten Beitrags), häufigste zuerst. */
export function wordCounts(responses: Pick<ResponseLike, 'text' | 'textKey' | 'hidden'>[], limit = 100): WordCount[] {
  const words = new Map<string, WordCount>()
  for (const r of responses) {
    if (!r.text || !r.textKey || r.hidden) continue
    const entry = words.get(r.textKey)
    if (entry) entry.count++
    else words.set(r.textKey, { key: r.textKey, text: r.text, count: 1 })
  }
  return [...words.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'de')).slice(0, limit)
}

/** Zahlen deutsch formatiert (Schätzfragen), höchstens zwei Nachkommastellen. */
export function formatNumber(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 2 })
}

/** Eine Antwort lesbar (Handy, Verwaltung, CSV). */
export function describeResponse(
  q: { kind: LiveQuestionKind; unit: string | null; answers: { id: string; label: string }[] },
  r: Pick<ResponseLike, 'answerId' | 'choices' | 'numberValue' | 'text'>
): string {
  switch (q.kind) {
    case 'ESTIMATE':
      return r.numberValue === null ? '' : `${formatNumber(r.numberValue)}${q.unit ? ` ${q.unit}` : ''}`
    case 'GUESS':
      return r.numberValue === null ? '' : `Schätzung: ${formatNumber(r.numberValue)}`
    case 'WORDCLOUD':
    case 'TEXT':
      return r.text ?? ''
    case 'RANKING':
      return chosenIds(r).map((id, place) => `${place + 1}. ${q.answers.find(a => a.id === id)?.label ?? '?'}`).join(', ')
    default: {
      const ids = chosenIds(r)
      return q.answers.filter(a => ids.includes(a.id)).map(a => a.label).join(', ')
    }
  }
}

/**
 * Ob eine Antwort richtig ist (nur Quizfragen). CHOICE: die gewählte Antwort ist eine der richtigen
 * (mehrere markierte = jede zählt), MULTI: genau die richtige Kombination, ESTIMATE: in der Toleranz,
 * TEXT: passt zu einer der eingetragenen Antworten (textMatches), es sei denn, die Verwaltung hat anders gewertet,
 * RANKING: genau die Reihenfolge der Positionen (wie bei Kahoot "Puzzle" - fast richtig zählt nicht).
 * GUESS kennt kein Richtig oder Falsch, nur Abstand (guessResult).
 */
export function isCorrectResponse(
  q: { kind: LiveQuestionKind; target: number | null; tolerance: number | null; answers: { id: string; label: string; isCorrect: boolean; position: number }[] },
  r: Pick<ResponseLike, 'answerId' | 'choices' | 'numberValue' | 'text' | 'judgedCorrect'>
): boolean {
  if (!isQuiz(q) || q.kind === 'GUESS') return false
  if (q.kind === 'TEXT' && r.judgedCorrect !== null) return r.judgedCorrect
  if (q.kind === 'ESTIMATE') return r.numberValue !== null && estimatePoints(r.numberValue, q.target!, q.tolerance) > 0
  if (q.kind === 'TEXT') return r.text !== null && textMatches(r.text, q.answers.filter(a => a.isCorrect).map(a => a.label))
  const ids = chosenIds(r)
  if (q.kind === 'RANKING') {
    const solution = [...q.answers].sort((a, b) => a.position - b.position)
    return ids.length === solution.length && solution.every((a, i) => ids[i] === a.id)
  }
  const correct = q.answers.filter(a => a.isCorrect).map(a => a.id)
  if (q.kind === 'CHOICE') return ids.length === 1 && correct.includes(ids[0])
  return ids.length === correct.length && correct.every(id => ids.includes(id))
}

export type TextGroup = WordCount & { correct: boolean; judged: boolean }

/**
 * Freitext: gleiche Antworten zusammengefasst (wordCounts, ohne ausgeblendete), je Gruppe ob sie
 * richtig ist und ob die Verwaltung das von Hand entschieden hat (`judged`).
 */
export function textGroups(
  q: Parameters<typeof isCorrectResponse>[0],
  responses: Pick<ResponseLike, 'text' | 'textKey' | 'hidden' | 'judgedCorrect'>[],
  limit: number
): TextGroup[] {
  const first = new Map<string, (typeof responses)[number]>()
  for (const r of responses) if (r.textKey && !first.has(r.textKey)) first.set(r.textKey, r)
  return wordCounts(responses, limit).map(w => {
    const r = first.get(w.key)!
    return {
      ...w,
      correct: isCorrectResponse(q, { answerId: null, choices: null, numberValue: null, text: r.text, judgedCorrect: r.judgedCorrect }),
      judged: r.judgedCorrect !== null
    }
  })
}

// ---------------------------------------------------------------------------------------
// Ansichten (JSON für Leinwand und Teilnehmende, siehe app/live/use-live-view.ts)

export type LiveAnswerView = {
  id: string
  label: string
  /** Erst ab der Auflösung - vorher verrät die Antwort nichts. */
  correct?: boolean
  count?: number
}

export type LiveView = {
  /** Fingerabdruck des Inhalts - das Long-Polling antwortet, sobald er sich ändert. */
  sig: string
  /** Serverzeit (ms), damit der Countdown auch bei falsch gehender Geräteuhr stimmt. */
  now: number
  title: string
  phase: LivePhase
  version: number
  pin: string | null
  joinLocked: boolean
  /** Ein Handy pro Team (LiveSession.teamMode): nur andere Beschriftungen und "Wer spielt mit?". */
  teamMode: boolean
  /** Wertung Minigolf (LiveSession.golf): die wenigsten Punkte gewinnen. */
  golf: boolean
  /** Minigolf: Teilnehmende dürfen gerade Fragen vorschlagen (LiveSession.suggestOpen). */
  suggestOpen: boolean
  questionCount: number
  /** Nummer der aktuellen Frage (0-basiert), -1 in der Lobby. */
  index: number
  playerCount: number
  hasQuiz: boolean
  question: null | {
    id: string
    kind: LiveQuestionKind
    text: string
    timeLimit: number | null
    endsAt: number | null
    quiz: boolean
    /** Bild zur Frage (app/api/live/bild/[imageId]). Aufdeck-Bilder auf den Handys erst ab der Auflösung. */
    imageId: string | null
    /**
     * Nur Leinwand, nur während einer Frage mit Aufdeck-Bild: Stand des Aufdeckens (Fragebeginn in
     * Serverzeit, von Hand aufgedeckte Stücke) - die Stücke selbst rechnet revealedTiles aus.
     */
    reveal?: { startedAt: number; steps: number }
    /** Teilnehmende: Das Bild wird gerade auf der Leinwand aufgedeckt (imageId ist dann null). */
    imageOnScreen?: boolean
    unit: string | null
    /** Nur CHOICE/MULTI/RANKING (Rangfolge in der Reihenfolge von rankingOrder, ohne correct/count). */
    answers: LiveAnswerView[]
    answeredCount: number
    /** Nur ESTIMATE, ab der Auflösung: richtiger Wert, Kennzahlen, für die Leinwand alle Werte. */
    estimate?: { target: number | null; stats: EstimateStats | null; values?: number[] }
    /** Nur WORDCLOUD: Leinwand schon während der Frage (live), Handys ab der Auflösung. */
    words?: WordCount[]
    /**
     * Nur TEXT, ab der Auflösung: die richtigen Antworten (leer = Umfrage), wie viele richtig lagen und
     * für die Leinwand die häufigsten Antworten (ohne ausgeblendete).
     */
    textResult?: { accepted: string[]; correctCount: number; answers?: TextGroup[] }
    /**
     * Nur RANKING, ab der Auflösung: gemeinsame Rangfolge (rankingResult), als Quiz die richtige Reihenfolge
     * (Antwort-IDs) und wie viele sie genau getroffen haben.
     */
    ranking?: { rows: RankingRow[]; solution: string[] | null; correctCount: number }
    /**
     * Nur GUESS, ab der Auflösung: Ja-Stimmen (null = zu wenige Antworten, dann auch sonst nichts), Kennzahlen der
     * Schätzungen und für die Leinwand alle Werte, der Größe nach (nicht in der Reihenfolge der Abgabe).
     */
    guess?: { yes: number | null; exact: number; stats: EstimateStats | null; values?: number[] }
  }
  /** Nur Leinwand: alle Teilnehmenden (Lobby, zum Entfernen). */
  players?: { id: string; nickname: string; members: string | null }[]
  /** Nur Leinwand mit Anmeldung (nie der Bildschirm), nur Minigolf: die Warteliste, älteste zuerst, ohne Namen. */
  suggestions?: { id: string; text: string }[]
  /** Rangliste (Leinwand: Top 5 bzw. Top 10 am Ende). */
  leaderboard?: Standing[]
  /** Nur Teilnehmende: eigener Stand (score/rank nur ab der Auflösung, sonst 0). */
  me?: {
    nickname: string
    members: string | null
    score: number
    rank: number
    answered: boolean
    /** CHOICE/MULTI/RANKING: gewählte Antworten (für die Formen auf dem Handy; Rangfolge in ihrer Reihenfolge). */
    answerIds: string[]
    /** Die eigene Antwort lesbar ("8 m", "Pizza, Sushi", Wortbeitrag). */
    answerText: string | null
    points: number | null
    correct: boolean | null
    /** Eigene Vorschläge, die noch in der Warteliste stehen. */
    suggestions: { id: string; text: string }[]
  }
}

/**
 * Baut die Ansicht für die Leinwand (`playerId` null) oder eine teilnehmende Person. Richtige
 * Antworten und die Verteilung stehen erst ab der Auflösung darin - auch für die Leinwand,
 * deren Daten im Browser einsehbar wären. Ausnahme Wortwolke: Sie hat nichts zu verraten und
 * wächst auf der Leinwand live mit. `screen`: der Bildschirm-Link - wie die Leinwand, aber ohne die Warteliste, denn
 * ungeprüfte Vorschläge gehen nur die Verwaltung etwas an.
 */
export async function loadView(sessionId: string, playerId: string | null, screen = false): Promise<LiveView | null> {
  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    include: { questions: { orderBy: { position: 'asc' }, include: { answers: { orderBy: { position: 'asc' } } } } }
  })
  if (!session) return null

  const host = playerId === null
  const revealed = session.phase === 'REVEAL' || session.phase === 'LEADERBOARD' || session.phase === 'FINISHED'
  const current = session.questions[session.currentIndex] ?? null
  const showQuestion = current && session.phase !== 'FINISHED'
  // Der Punktestand kostet eine Abfrage über alle - nur laden, wo er angezeigt wird.
  const needsStandings = host ? session.phase === 'LEADERBOARD' || session.phase === 'FINISHED' : revealed

  const [players, playerCount, responses, table, suggestions] = await Promise.all([
    host
      ? prisma.livePlayer.findMany({ where: { sessionId }, select: { id: true, nickname: true, members: true }, orderBy: { createdAt: 'asc' } })
      : prisma.livePlayer.findMany({ where: { id: playerId, sessionId }, select: { id: true, nickname: true, members: true } }),
    prisma.livePlayer.count({ where: { sessionId } }),
    current
      ? prisma.liveResponse.findMany({
          where: { questionId: current.id },
          select: { playerId: true, answerId: true, choices: true, numberValue: true, text: true, textKey: true, hidden: true, judgedCorrect: true, points: true }
        })
      : [],
    needsStandings ? standings(sessionId, session.golf) : Promise.resolve([] as Standing[]),
    session.golf && !screen && session.phase !== 'FINISHED'
      ? prisma.liveSuggestion.findMany({ where: { sessionId, ...(host ? {} : { playerId }) }, select: { id: true, text: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
      : []
  ])
  if (!host && players.length === 0) return null

  const counts = answerCounts(responses)
  const quizNow = current ? isQuiz(current) : false
  const guess = current?.kind === 'GUESS' ? guessResult(current, responses, session) : null

  let question: LiveView['question'] = null
  if (showQuestion) {
    question = {
      id: current.id,
      kind: current.kind,
      text: current.text,
      timeLimit: current.timeLimit,
      endsAt: session.phase === 'QUESTION' && session.questionEndsAt ? session.questionEndsAt.getTime() : null,
      quiz: quizNow,
      imageId: host || imageVisibleToPlayers(current, session) ? current.imageId : null,
      unit: current.unit,
      answers: current.kind === 'CHOICE' || current.kind === 'MULTI'
        ? current.answers.map(a => ({ id: a.id, label: a.label, ...(revealed ? { correct: a.isCorrect, count: counts.get(a.id) ?? 0 } : {}) }))
        : current.kind === 'RANKING' ? rankingOrder(current).map(a => ({ id: a.id, label: a.label })) : [],
      answeredCount: responses.length
    }
    if (current.imageReveal && current.imageId && session.phase === 'QUESTION') {
      if (host) question.reveal = { startedAt: session.questionStartedAt?.getTime() ?? 0, steps: session.revealSteps }
      else question.imageOnScreen = true
    }
    if (current.kind === 'ESTIMATE' && revealed) {
      const values = responses.map(r => r.numberValue).filter((v): v is number => v !== null)
      question.estimate = { target: current.target, stats: estimateStats(values), ...(host ? { values: values.slice(0, 500) } : {}) }
    }
    if (guess) {
      const values = guess.yes === null ? [] : responses.map(r => r.numberValue).filter((v): v is number => v !== null).sort((a, b) => a - b)
      question.guess = {
        yes: guess.yes,
        exact: [...guess.points.values()].filter(p => p === 0).length,
        stats: estimateStats(values),
        ...(host ? { values } : {})
      }
    }
    if (current.kind === 'WORDCLOUD' && (host || revealed)) question.words = wordCounts(responses)
    if (current.kind === 'RANKING' && revealed) {
      question.ranking = {
        rows: rankingResult(current.answers, responses),
        solution: quizNow ? current.answers.map(a => a.id) : null,
        correctCount: quizNow ? responses.filter(r => isCorrectResponse(current, r)).length : 0
      }
    }
    if (current.kind === 'TEXT' && revealed) {
      const accepted = current.answers.filter(a => a.isCorrect).map(a => a.label)
      question.textResult = {
        accepted,
        correctCount: responses.filter(r => isCorrectResponse(current, r)).length,
        ...(host ? { answers: textGroups(current, responses, 30) } : {})
      }
    }
  }

  const view: Omit<LiveView, 'sig' | 'now'> = {
    title: session.title,
    phase: session.phase,
    version: session.version,
    pin: session.pin,
    joinLocked: session.joinLocked,
    teamMode: session.teamMode,
    golf: session.golf,
    suggestOpen: session.golf && session.suggestOpen,
    questionCount: session.questions.length,
    index: session.currentIndex,
    playerCount,
    hasQuiz: session.questions.some(isQuiz),
    question
  }

  if (host) {
    view.players = players
    if (session.golf && !screen) view.suggestions = suggestions
    if (session.phase === 'LEADERBOARD') view.leaderboard = table.slice(0, 5)
    if (session.phase === 'FINISHED') view.leaderboard = table.slice(0, 10)
  } else {
    const mine = table.find(row => row.playerId === playerId)
    const response = responses.find(r => r.playerId === playerId) ?? null
    view.me = {
      nickname: players[0].nickname,
      members: players[0].members,
      score: mine?.score ?? 0,
      rank: mine?.rank ?? 0,
      answered: !!response,
      answerIds: response ? chosenIds(response) : [],
      answerText: response && current ? describeResponse(current, response) : null,
      points: current?.kind === 'GUESS' ? guessPoints(guess, players[0].id) : revealed && response ? response.points : null,
      correct: revealed && current && quizNow && current.kind !== 'GUESS' ? !!response && isCorrectResponse(current, response) : null,
      suggestions
    }
    // Teilnehmende sehen am Ende nur das Treppchen, nicht die Liste aller anderen.
    if (session.phase === 'FINISHED') view.leaderboard = table.slice(0, 3)
  }

  const sig = createHash('sha1').update(JSON.stringify(view)).digest('base64url')
  return { ...view, sig, now: Date.now() }
}

// ---------------------------------------------------------------------------------------
// Ergebnisse für Verwaltungsseite und CSV-Export

export async function loadLiveResults(sessionId: string) {
  const session = await prisma.liveSession.findUniqueOrThrow({ where: { id: sessionId }, select: { golf: true, phase: true, currentIndex: true } })
  const [questions, table] = await Promise.all([
    prisma.liveQuestion.findMany({
      where: { sessionId },
      orderBy: { position: 'asc' },
      include: {
        answers: { orderBy: { position: 'asc' } },
        responses: {
          select: {
            playerId: true, answerId: true, choices: true, numberValue: true, text: true, textKey: true, hidden: true,
            judgedCorrect: true, points: true, elapsedMs: true, player: { select: { nickname: true } }
          }
        }
      }
    }),
    standings(sessionId, session.golf)
  ])
  return {
    standings: table,
    questions: questions.map(({ yesCount, ...q }) => {
      const values = q.responses.map(r => r.numberValue).filter((v): v is number => v !== null)
      // Nur über guessResult: yesCount selbst bleibt draußen, damit keine Seite die laufende Ja-Zahl zeigen kann.
      const guess = q.kind === 'GUESS' ? guessResult({ position: q.position, yesCount }, q.responses, session) : null
      return {
        ...q,
        guess,
        quiz: isQuiz(q),
        counts: answerCounts(q.responses),
        estimate: q.kind === 'ESTIMATE' || (guess && guess.yes !== null) ? estimateStats(values) : null,
        words: q.kind === 'WORDCLOUD' ? wordCounts(q.responses, 1000) : [],
        ranking: q.kind === 'RANKING' ? rankingResult(q.answers, q.responses) : [],
        textAnswers: q.kind === 'TEXT' ? textGroups(q, q.responses, 1000) : []
      }
    })
  }
}
