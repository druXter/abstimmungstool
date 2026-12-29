'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { Prisma, type LiveQuestionKind } from '@prisma/client'
import { aiConfigured, askAi } from 'suite-kit'
import { prisma } from './lib/prisma'
import { generateToken, getCurrentUser, requireUser } from './lib/auth'
import { canCreatePolls } from './lib/permissions'
import { formString, normalizeEmail } from './lib/form'
import { clientIp, liveJoinRules, livePinRules, quizRules, refund, reserve } from './lib/throttle'
import { currentPlayer, issuePlayerToken } from './lib/live-player'
import { deleteUnusedImages, readImage } from './lib/live-images'
import { AI_DIFFICULTIES, AI_MAX_QUESTIONS, AI_MAX_TOPIC_LENGTH, quizTask, readQuizQuestions, type AiDifficulty } from './lib/live-ai'
import type { ImportedQuestion } from './lib/live-import'
import {
  ANSWER_GRACE_MS, cleanMembers, cleanNickname, cleanSuggestion, cleanTextAnswer, cleanWord, controlLive, estimatePoints, freePin, getLiveLevel, isCorrectResponse, isFullRanking, isQuiz,
  LIVE_CONTROLS, LIVE_QUESTION_KINDS, MAX_ANSWER_LENGTH, MAX_ANSWERS, MAX_PLAYERS, MAX_QUESTION_LENGTH, MAX_QUESTIONS, MAX_SUGGESTIONS, MAX_SUGGESTIONS_PER_PLAYER, MIN_ANSWERS,
  nicknameKey, notifyLive, pointsFor, settleQuestion, takeSuggestion, textMatches, TIME_LIMITS, type LiveControl, type LiveLevel, type TakeResult
} from './lib/live'

const MAX_TITLE_LENGTH = 200
const MAX_UNIT_LENGTH = 20
/** Schätzwerte jenseits davon sind Tippfehler oder Unsinn. */
const MAX_ABS_NUMBER = 1e12

type QuestionInput = {
  text: string
  kind: LiveQuestionKind
  timeLimit: number | null
  answers: { label: string; isCorrect: boolean }[]
  target: number | null
  tolerance: number | null
  unit: string | null
  /** Bestehendes Bild behalten (ID aus dem Editor) oder neues hochgeladenes. */
  keepImageId: string | null
  /** Bild auf der Leinwand nach und nach aufdecken. */
  imageReveal: boolean
  newImage: { type: string; data: Uint8Array<ArrayBuffer> } | null
}

/** Zahl aus einem Formularfeld, Komma oder Punkt als Dezimaltrenner. Leer/ungültig -> null. */
function parseNumber(raw: string): number | null {
  const value = Number(raw.replace(/\s/g, '').replace(',', '.'))
  return raw.trim() !== '' && Number.isFinite(value) && Math.abs(value) <= MAX_ABS_NUMBER ? value : null
}

/**
 * Liest die Fragen aus dem Editor (app/live/questions-editor.tsx): q<i>_text, q<i>_kind, q<i>_time,
 * bei Auswahl q<i>_a<j>/q<i>_c<j>, bei Rangfolge q<i>_a<j> und q<i>_order (diese Reihenfolge ist die Lösung), bei Freitext q<i>_a<j> (richtige Antworten), bei Schätzfragen q<i>_target/q<i>_tolerance/q<i>_unit, dazu
 * q<i>_image (neues Bild), q<i>_imageId (bisheriges behalten) bzw. q<i>_noimage, q<i>_reveal (Bild
 * aufdecken). Unvollständige
 * Fragen fallen still weg, ebenso Häkchen an leeren Antworten. In Minigolf-Runden (`golf`) zählt nur GUESS: Alle anderen
 * Fragen verlieren ihre Lösung und werden Umfragen; ohne Minigolf gibt es GUESS nicht.
 */
async function parseQuestions(formData: FormData, golf: boolean): Promise<QuestionInput[]> {
  const questions: QuestionInput[] = []
  for (let i = 0; i < MAX_QUESTIONS; i++) {
    const text = formString(formData, `q${i}_text`, MAX_QUESTION_LENGTH)
    if (!text) continue
    const kind = LIVE_QUESTION_KINDS.find(k => k === formData.get(`q${i}_kind`)) ?? 'CHOICE'
    if (kind === 'GUESS' && !golf) continue
    const answers: QuestionInput['answers'] = []
    if (kind === 'CHOICE' || kind === 'MULTI') {
      for (let j = 0; j < MAX_ANSWERS; j++) {
        const label = formString(formData, `q${i}_a${j}`, MAX_ANSWER_LENGTH)
        if (label) answers.push({ label, isCorrect: !golf && formData.get(`q${i}_c${j}`) === 'on' })
      }
      if (answers.length < MIN_ANSWERS) continue
    } else if (kind === 'RANKING') {
      // Als Quiz sind alle Antworten "richtig" - ihre Reihenfolge ist die Lösung (isQuiz, isCorrectResponse).
      const quiz = !golf && formData.get(`q${i}_order`) === 'on'
      for (let j = 0; j < MAX_ANSWERS; j++) {
        const label = formString(formData, `q${i}_a${j}`, MAX_ANSWER_LENGTH)
        if (label) answers.push({ label, isCorrect: quiz })
      }
      if (answers.length < MIN_ANSWERS) continue
    } else if (kind === 'TEXT' && !golf) {
      // Alle eingetragenen Antworten sind richtig (Schreibweisen); keine = offene Frage ohne Punkte.
      for (let j = 0; j < MAX_ANSWERS; j++) {
        const label = formString(formData, `q${i}_a${j}`, MAX_ANSWER_LENGTH)
        if (label) answers.push({ label, isCorrect: true })
      }
    }
    const time = Number.parseInt(formString(formData, `q${i}_time`, 5), 10)
    const target = kind === 'ESTIMATE' && !golf ? parseNumber(formString(formData, `q${i}_target`, 30)) : null
    const tolerance = target !== null ? parseNumber(formString(formData, `q${i}_tolerance`, 30)) : null
    const noImage = formData.get(`q${i}_noimage`) === 'on'
    questions.push({
      text,
      kind,
      timeLimit: (TIME_LIMITS as readonly number[]).includes(time) ? time : null,
      answers,
      target,
      tolerance: tolerance !== null && tolerance > 0 ? tolerance : null,
      unit: kind === 'ESTIMATE' ? formString(formData, `q${i}_unit`, MAX_UNIT_LENGTH) || null : null,
      keepImageId: noImage ? null : formString(formData, `q${i}_imageId`, 50) || null,
      imageReveal: formData.get(`q${i}_reveal`) === 'on',
      newImage: noImage ? null : await readImage(formData.get(`q${i}_image`))
    })
  }
  return questions
}

/**
 * Legt die Fragen einer Runde an, samt neu hochgeladener Bilder. Ein "behaltenes" Bild muss zu
 * DIESER Runde gehören - eine fremde Bild-ID aus einem manipulierten Formular wird ignoriert.
 */
async function writeQuestions(tx: Prisma.TransactionClient, sessionId: string, questions: QuestionInput[]) {
  const own = new Set((await tx.liveImage.findMany({ where: { sessionId }, select: { id: true } })).map(i => i.id))
  for (const [position, q] of questions.entries()) {
    let imageId = q.keepImageId && own.has(q.keepImageId) ? q.keepImageId : null
    if (q.newImage) imageId = (await tx.liveImage.create({ data: { sessionId, type: q.newImage.type, data: q.newImage.data } })).id
    await tx.liveQuestion.create({
      data: {
        sessionId, position, text: q.text, kind: q.kind, timeLimit: q.timeLimit, target: q.target, tolerance: q.tolerance, unit: q.unit, imageId,
        imageReveal: q.imageReveal && imageId !== null,
        answers: { create: q.answers.map((a, index) => ({ position: index, label: a.label, isCorrect: a.isCorrect })) }
      }
    })
  }
}

/** Die Runde, wenn das eingeloggte Konto sie mindestens auf `required` verwalten darf, sonst null. */
async function manageableSession(sessionId: string, required: LiveLevel = 'moderator') {
  const session = await prisma.liveSession.findUnique({ where: { id: sessionId } })
  if (!session) return null
  const level = await getLiveLevel(await getCurrentUser(), session)
  if (!level || (required === 'owner' && level !== 'owner')) return null
  return session
}

/**
 * Spielart aus dem Formular (app/live/round-editor.tsx). Minigolf schließt den Team-Modus aus (schema.prisma
 * LiveSession.golf), die Warteliste gibt es nur dort - mit ihr darf eine Runde auch ohne eigene Fragen anfangen.
 */
function roundMode(formData: FormData): { golf: boolean; teamMode: boolean; suggestOpen: boolean } {
  const golf = formData.get('golf') === 'on'
  return { golf, teamMode: !golf && formData.get('teamMode') === 'on', suggestOpen: golf && formData.get('suggestOpen') === 'on' }
}

export async function createLive(formData: FormData) {
  const user = await requireUser('/live/neu')
  if (!canCreatePolls(user)) return

  const title = formString(formData, 'title', MAX_TITLE_LENGTH)
  const mode = roundMode(formData)
  const questions = await parseQuestions(formData, mode.golf)
  if (!title || (questions.length === 0 && !mode.suggestOpen)) redirect('/live/neu?fehler=leer')

  const pin = await freePin()
  const session = await prisma.$transaction(async tx => {
    const created = await tx.liveSession.create({ data: { title, ownerId: user.id, pin, ...mode } })
    await writeQuestions(tx, created.id, questions)
    return created
  }, { timeout: 20_000 })
  redirect(`/live/${session.id}/verwalten?angelegt=1`)
}

/** Bearbeiten nur, solange niemand geantwortet hat - sonst passten Antworten und Punkte nicht mehr zu den Fragen. */
export async function updateLive(formData: FormData) {
  const session = await manageableSession(formString(formData, 'sessionId', 50))
  if (!session) return

  const title = formString(formData, 'title', MAX_TITLE_LENGTH)
  const mode = roundMode(formData)
  const questions = await parseQuestions(formData, mode.golf)
  if (!title || (questions.length === 0 && !mode.suggestOpen)) redirect(`/live/${session.id}/bearbeiten?fehler=leer`)
  if (await prisma.liveResponse.count({ where: { question: { sessionId: session.id } } })) {
    redirect(`/live/${session.id}/verwalten?fehler=gespielt`)
  }

  await prisma.$transaction(async tx => {
    await tx.liveQuestion.deleteMany({ where: { sessionId: session.id } })
    await writeQuestions(tx, session.id, questions)
    if (!mode.golf) await tx.liveSuggestion.deleteMany({ where: { sessionId: session.id } })
    await tx.liveSession.update({ where: { id: session.id }, data: { title, ...mode, version: { increment: 1 } } })
  }, { timeout: 20_000 })
  await deleteUnusedImages(session.id)
  notifyLive(session.id)
  redirect(`/live/${session.id}/verwalten?gespeichert=1`)
}

/**
 * Runde duplizieren (wie duplicatePoll): Fragen, Bilder und Spielart (Team-Modus, Minigolf, Warteliste an oder aus) in eine neue Runde des angemeldeten Kontos, ohne
 * Teilnehmende, Antworten, geteilte Konten und Bildschirm-Link - danach gleich in den Editor, zum Abwandeln.
 */
export async function copyLive(formData: FormData) {
  const source = await manageableSession(formString(formData, 'sessionId', 50))
  const user = await getCurrentUser()
  if (!source || !user || !canCreatePolls(user)) return

  const pin = await freePin()
  const copy = await prisma.$transaction(async tx => {
    const created = await tx.liveSession.create({
      data: { title: `${source.title} (Kopie)`.slice(0, MAX_TITLE_LENGTH), ownerId: user.id, pin, teamMode: source.teamMode, golf: source.golf, suggestOpen: source.suggestOpen }
    })
    const questions = await tx.liveQuestion.findMany({
      where: { sessionId: source.id },
      orderBy: { position: 'asc' },
      include: { image: { select: { type: true, data: true } }, answers: { orderBy: { position: 'asc' } } }
    })
    // Eigene Bild-Zeilen: Wird das Original gelöscht oder bearbeitet, bleiben die Bilder der Kopie.
    for (const { position, text, kind, timeLimit, target, tolerance, unit, imageReveal, image, answers } of questions) {
      const imageId = image ? (await tx.liveImage.create({ data: { sessionId: created.id, type: image.type, data: image.data } })).id : null
      await tx.liveQuestion.create({
        data: {
          sessionId: created.id, position, text, kind, timeLimit, target, tolerance, unit, imageId, imageReveal,
          answers: { create: answers.map(a => ({ position: a.position, label: a.label, isCorrect: a.isCorrect })) }
        }
      })
    }
    return created
  }, { timeout: 20_000 })
  redirect(`/live/${copy.id}/bearbeiten?kopie=1`)
}

export type QuizSuggestion = { ok: true; questions: ImportedQuestion[] } | { ok: false; reason: 'invalid' | 'off' | 'viele' | 'fehler' }

/**
 * KI-Vorschläge für Quizfragen (app/lib/live-ai.ts) an den Editor zurückgeben. Speichert nichts: Die Fragen stehen
 * danach zum Prüfen im Formular. Nur auf Knopfdruck und nur für Konten, die Runden anlegen dürfen.
 */
export async function suggestLiveQuestions(topic: string, count: number, difficulty: AiDifficulty): Promise<QuizSuggestion> {
  const user = await getCurrentUser()
  if (!user || !canCreatePolls(user)) return { ok: false, reason: 'invalid' }
  if (
    typeof topic !== 'string' || !topic.trim() || topic.length > AI_MAX_TOPIC_LENGTH || !AI_DIFFICULTIES.includes(difficulty) ||
    !Number.isInteger(count) || count < 1 || count > AI_MAX_QUESTIONS
  ) return { ok: false, reason: 'invalid' }
  if (!aiConfigured()) return { ok: false, reason: 'off' }
  if (!(await reserve(quizRules(user.id)))) return { ok: false, reason: 'viele' }

  const label = 'Quizfragen'
  const answer = await askAi(quizTask({ topic, count, difficulty }), { label })
  if (answer === null) return { ok: false, reason: 'fehler' }
  const questions = readQuizQuestions(answer, count)
  if (!questions) console.error(`${label}: Antwort von OpenAI passt nicht zum Schema`)
  return questions?.length ? { ok: true, questions } : { ok: false, reason: 'fehler' }
}

/** Zurück in die Lobby: Teilnehmende und Antworten weg, neue PIN - für die nächste Runde mit denselben Fragen. */
export async function resetLive(formData: FormData) {
  const session = await manageableSession(formString(formData, 'sessionId', 50))
  if (!session) return

  await prisma.$transaction([
    prisma.livePlayer.deleteMany({ where: { sessionId: session.id } }),
    // Die Ja-Stimmen hängen an der Frage, nicht an den Teilnehmenden.
    prisma.liveQuestion.updateMany({ where: { sessionId: session.id }, data: { yesCount: 0 } }),
    prisma.liveSession.update({
      where: { id: session.id },
      data: {
        phase: 'LOBBY', currentIndex: -1, pin: await freePin(), joinLocked: false, questionStartedAt: null,
        questionEndsAt: null, startedAt: null, finishedAt: null, version: { increment: 1 }
      }
    })
  ])
  notifyLive(session.id)
  redirect(`/live/${session.id}/verwalten?neu=1`)
}

/** Löschen nur für Owner und Admins (nicht für Konten, mit denen die Runde geteilt ist). */
export async function deleteLive(formData: FormData) {
  const session = await manageableSession(formString(formData, 'sessionId', 50), 'owner')
  if (!session) return
  await prisma.liveSession.delete({ where: { id: session.id } })
  notifyLive(session.id)
  redirect('/meine-abstimmungen')
}

/** Mit einem bestehenden Konto teilen (wie sharePoll). Nur Owner und Admins. */
export async function shareLive(formData: FormData) {
  const session = await manageableSession(formString(formData, 'sessionId', 50), 'owner')
  if (!session) return
  const email = normalizeEmail(formString(formData, 'email', 254))
  const target = email ? await prisma.user.findUnique({ where: { email }, select: { id: true } }) : null
  if (!target) redirect(`/live/${session.id}/verwalten?teilenFehler=unbekannt`)
  if (target.id === session.ownerId) redirect(`/live/${session.id}/verwalten?teilenFehler=owner`)

  await prisma.liveAccess.upsert({
    where: { sessionId_userId: { sessionId: session.id, userId: target.id } },
    update: {},
    create: { sessionId: session.id, userId: target.id }
  })
  redirect(`/live/${session.id}/verwalten?geteilt=1`)
}

export async function unshareLive(formData: FormData) {
  const access = await prisma.liveAccess.findUnique({ where: { id: formString(formData, 'accessId', 50) } })
  if (!access) return
  const session = await manageableSession(access.sessionId, 'owner')
  if (!session) return
  await prisma.liveAccess.delete({ where: { id: access.id } })
  revalidatePath(`/live/${session.id}/verwalten`)
}

/**
 * Bildschirm-Link (LiveSession.screenKey) erzeugen, neu erzeugen (der alte gilt sofort nicht mehr) oder abschalten -
 * wie die Tafel einer Sitzung. Ein offener Bildschirm mit altem Link wird geweckt, bekommt 404 und zeigt nichts mehr.
 */
export async function updateLiveScreen(formData: FormData) {
  const session = await manageableSession(formString(formData, 'sessionId', 50))
  if (!session) return
  const off = formString(formData, 'intent', 10) === 'off'
  await prisma.liveSession.update({ where: { id: session.id }, data: { screenKey: off ? null : generateToken() } })
  notifyLive(session.id)
  redirect(`/live/${session.id}/verwalten?${off ? 'bildschirmAus' : 'bildschirm'}=1#bildschirm`)
}

/** Leinwand: weiterschalten, beenden, Beitritt sperren/öffnen (siehe controlLive). */
export async function controlLiveAction(sessionId: string, op: LiveControl, version: number): Promise<boolean> {
  if (typeof sessionId !== 'string' || !LIVE_CONTROLS.includes(op) || !Number.isInteger(version)) return false
  const session = await manageableSession(sessionId)
  if (!session) return false
  return controlLive(session.id, op, version)
}

/** Leinwand: einen Vorschlag aus der Warteliste als Frage übernehmen, als nächste oder ans Ende (takeSuggestion). */
export async function takeLiveSuggestion(sessionId: string, suggestionId: string, next: boolean): Promise<TakeResult> {
  if (typeof sessionId !== 'string' || typeof suggestionId !== 'string' || typeof next !== 'boolean') return 'gone'
  const session = await manageableSession(sessionId)
  return session ? takeSuggestion(session.id, suggestionId, next) : 'gone'
}

/** Leinwand: einen Vorschlag ablehnen (löschen). */
export async function rejectLiveSuggestion(sessionId: string, suggestionId: string): Promise<void> {
  if (typeof sessionId !== 'string' || typeof suggestionId !== 'string') return
  const session = await manageableSession(sessionId)
  if (!session) return
  await prisma.liveSuggestion.deleteMany({ where: { id: suggestionId, sessionId: session.id } })
  // 'state', damit der Vorschlag auch auf dem Handy verschwindet, von dem er kam.
  notifyLive(session.id)
}

/** Leinwand: eine teilnehmende Person entfernen (samt ihren Antworten und Vorschlägen). */
export async function kickLivePlayer(sessionId: string, playerId: string): Promise<void> {
  if (typeof sessionId !== 'string' || typeof playerId !== 'string') return
  const session = await manageableSession(sessionId)
  if (!session) return
  await prisma.livePlayer.deleteMany({ where: { id: playerId, sessionId: session.id } })
  // 'state', damit auch das Gerät der entfernten Person es sofort merkt.
  notifyLive(session.id)
  await settleQuestion(session.id)
}

/**
 * Leinwand: ein Wort aus der Wortwolke ausblenden (alle Beiträge mit diesem Wort, unabhängig von
 * der Schreibweise) - für Unpassendes, das sonst groß an der Wand stünde.
 */
export async function hideLiveWord(sessionId: string, questionId: string, key: string): Promise<void> {
  if (typeof sessionId !== 'string' || typeof questionId !== 'string' || typeof key !== 'string') return
  const session = await manageableSession(sessionId)
  if (!session) return
  await prisma.liveResponse.updateMany({ where: { questionId, textKey: key, question: { sessionId: session.id } }, data: { hidden: true } })
  notifyLive(session.id)
}

/**
 * Freitext nachträglich werten (Leinwand bei der Auflösung): alle gleichen Antworten (`key` =
 * textKey) einer Quizfrage als richtig oder falsch, Punkte neu nach der gemessenen Antwortzeit.
 * Entspricht die Wertung dem automatischen Abgleich, wird sie wieder "automatisch" (null) - so
 * lässt sich ein Fehlklick spurlos zurücknehmen. Nur für abgeschlossene Fragen: Danach kommen
 * keine Antworten mehr dazu, die anders gewertet würden.
 */
export async function judgeLiveText(sessionId: string, questionId: string, key: string, correct: boolean): Promise<void> {
  if (typeof sessionId !== 'string' || typeof questionId !== 'string' || typeof key !== 'string' || typeof correct !== 'boolean') return
  const session = await manageableSession(sessionId)
  if (!session) return
  const question = await prisma.liveQuestion.findFirst({
    where: { id: questionId, sessionId: session.id, kind: 'TEXT' },
    include: { answers: { select: { id: true, label: true, isCorrect: true, position: true } } }
  })
  if (!question || !isQuiz(question)) return
  const closed = question.position < session.currentIndex || (question.position === session.currentIndex && session.phase !== 'QUESTION') || session.phase === 'FINISHED'
  if (!closed) return

  const accepted = question.answers.filter(a => a.isCorrect).map(a => a.label)
  const responses = await prisma.liveResponse.findMany({ where: { questionId, textKey: key }, select: { id: true, text: true, elapsedMs: true } })
  if (responses.length === 0) return
  const points = (elapsedMs: number) => pointsFor(correct, elapsedMs, question.timeLimit)
  await prisma.$transaction(responses.map(r => prisma.liveResponse.update({
    where: { id: r.id },
    data: { judgedCorrect: r.text !== null && textMatches(r.text, accepted) === correct ? null : correct, points: points(r.elapsedMs) }
  })))
  notifyLive(session.id)
}

/**
 * Beitritt per PIN und Spitzname. Wer in dieser Runde schon ein gültiges Cookie hat, landet
 * direkt wieder im Spiel (z.B. nach versehentlichem Schließen des Tabs).
 */
export async function joinLive(formData: FormData) {
  const pin = formString(formData, 'pin', 20).replace(/\D/g, '')
  const rawName = formString(formData, 'nickname', 100)
  // Nur für die Beschriftung ("Teamname"): aus dem Link bzw. QR-Code, ab der richtigen PIN aus der Runde selbst.
  let team = formData.get('team') === '1'
  const back = (error: string) => {
    const params = new URLSearchParams({ fehler: error })
    if (pin) params.set('pin', pin)
    if (rawName) params.set('name', rawName.slice(0, 40))
    if (team) params.set('team', '1')
    return `/live?${params}`
  }

  const ip = await clientIp()
  const pinRules = livePinRules(ip)
  if (!(await reserve(pinRules))) redirect(back('gesperrt'))

  const session = pin.length === 6 ? await prisma.liveSession.findUnique({ where: { pin } }) : null
  if (!session || session.phase === 'FINISHED') redirect(back('pin'))
  await refund(pinRules)
  team = session.teamMode

  if (await currentPlayer(session.id)) redirect(`/live/${session.id}`)
  if (session.joinLocked) redirect(back('zu'))

  const nickname = cleanNickname(rawName)
  if (!nickname) redirect(back('name'))
  if (ip !== 'unknown' && !(await reserve(liveJoinRules(ip, session.id)))) redirect(back('viele'))
  if ((await prisma.livePlayer.count({ where: { sessionId: session.id } })) >= MAX_PLAYERS) redirect(back('voll'))

  let created = false
  try {
    await prisma.livePlayer.create({
      data: { sessionId: session.id, nickname, nicknameKey: nicknameKey(nickname), tokenHash: await issuePlayerToken(session.id) }
    })
    created = true
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
  }
  if (!created) redirect(back('vergeben'))

  notifyLive(session.id, 'activity')
  redirect(`/live/${session.id}`)
}

/** Team-Modus: "Wer spielt mit?" aus der Lobby - freiwillig, leer löscht den Eintrag. */
export async function saveTeamMembers(sessionId: string, members: string): Promise<boolean> {
  if (typeof sessionId !== 'string' || typeof members !== 'string') return false
  const player = await currentPlayer(sessionId)
  if (!player) return false
  const { count } = await prisma.livePlayer.updateMany({
    where: { id: player.id, session: { teamMode: true, phase: 'LOBBY' } },
    data: { members: cleanMembers(members) }
  })
  if (count > 0) notifyLive(sessionId, 'activity')
  return count > 0
}

export type SuggestResult = { ok: true } | { ok: false; reason: 'gone' | 'closed' | 'invalid' | 'limit' | 'full' }

/** Minigolf: eine Frage in die Warteliste stellen (LiveSuggestion). Gespielt wird sie erst, wenn die Verwaltung sie übernimmt. */
export async function addLiveSuggestion(sessionId: string, input: string): Promise<SuggestResult> {
  if (typeof sessionId !== 'string' || typeof input !== 'string') return { ok: false, reason: 'invalid' }
  const player = await currentPlayer(sessionId)
  if (!player) return { ok: false, reason: 'gone' }
  const text = cleanSuggestion(input)
  if (!text) return { ok: false, reason: 'invalid' }
  const session = await prisma.liveSession.findUnique({ where: { id: sessionId }, select: { golf: true, suggestOpen: true, phase: true } })
  if (!session?.golf || !session.suggestOpen || session.phase === 'FINISHED') return { ok: false, reason: 'closed' }

  const [mine, all] = await Promise.all([
    prisma.liveSuggestion.count({ where: { playerId: player.id } }),
    prisma.liveSuggestion.count({ where: { sessionId } })
  ])
  if (mine >= MAX_SUGGESTIONS_PER_PLAYER) return { ok: false, reason: 'limit' }
  if (all >= MAX_SUGGESTIONS) return { ok: false, reason: 'full' }
  await prisma.liveSuggestion.create({ data: { sessionId, playerId: player.id, text } })
  notifyLive(sessionId, 'activity')
  return { ok: true }
}

/** Minigolf: einen eigenen, noch wartenden Vorschlag zurückziehen. */
export async function withdrawLiveSuggestion(sessionId: string, suggestionId: string): Promise<void> {
  if (typeof sessionId !== 'string' || typeof suggestionId !== 'string') return
  const player = await currentPlayer(sessionId)
  if (!player) return
  const { count } = await prisma.liveSuggestion.deleteMany({ where: { id: suggestionId, playerId: player.id } })
  if (count > 0) notifyLive(sessionId, 'activity')
}

export type AnswerResult = { ok: true } | { ok: false; reason: 'gone' | 'late' | 'invalid' }

/** Was das Handy je nach Frageart schickt. */
export type LiveAnswerInput = { answerId?: string; answerIds?: string[]; value?: number; text?: string; yes?: boolean }
// answerIds: MULTI die gewählten, RANKING alle in der gewählten Reihenfolge. GUESS: yes und value (die Schätzung).

/**
 * Antwort auf die aktuelle Frage. Die erste zählt (wie bei Kahoot); die Zeit misst der Server
 * ab Fragebeginn, die Punkte stehen damit sofort fest:
 * - CHOICE/MULTI: Schnelligkeit (pointsFor), MULTI nur bei genau der richtigen Kombination
 * - RANKING: alle Antworten genau einmal; als Quiz Schnelligkeit, nur bei genau der richtigen Reihenfolge
 * - ESTIMATE: Nähe zum richtigen Wert (estimatePoints)
 * - TEXT: Schnelligkeit, wenn die Antwort zu einer richtigen passt (textMatches)
 * - WORDCLOUD: nie Punkte
 * - GUESS: erst nach der Auflösung berechnet (guessResult). Das eigene Ja oder Nein geht nur in den Zähler der Frage
 *   und wird nie bei der Antwort gespeichert.
 */
export async function answerLive(sessionId: string, index: number, input: LiveAnswerInput): Promise<AnswerResult> {
  if (typeof sessionId !== 'string' || !Number.isInteger(index) || typeof input !== 'object' || input === null) return { ok: false, reason: 'invalid' }
  const player = await currentPlayer(sessionId)
  if (!player) return { ok: false, reason: 'gone' }

  const session = await prisma.liveSession.findUnique({
    where: { id: sessionId },
    select: { phase: true, currentIndex: true, questionStartedAt: true, questionEndsAt: true }
  })
  const now = Date.now()
  if (
    !session || session.phase !== 'QUESTION' || session.currentIndex !== index || !session.questionStartedAt ||
    (session.questionEndsAt && now > session.questionEndsAt.getTime() + ANSWER_GRACE_MS)
  ) return { ok: false, reason: 'late' }

  const question = await prisma.liveQuestion.findUnique({
    where: { sessionId_position: { sessionId, position: index } },
    include: { answers: { orderBy: { position: 'asc' }, select: { id: true, label: true, isCorrect: true, position: true } } }
  })
  if (!question) return { ok: false, reason: 'invalid' }
  const elapsedMs = Math.max(now - session.questionStartedAt.getTime(), 0)

  let data: Omit<Prisma.LiveResponseUncheckedCreateInput, 'questionId' | 'playerId' | 'elapsedMs' | 'points'>
  switch (question.kind) {
    case 'CHOICE': {
      if (typeof input.answerId !== 'string' || !question.answers.some(a => a.id === input.answerId)) return { ok: false, reason: 'invalid' }
      data = { answerId: input.answerId }
      break
    }
    case 'MULTI': {
      const ids = Array.isArray(input.answerIds) ? [...new Set(input.answerIds.filter(id => typeof id === 'string'))] : []
      if (ids.length === 0 || !ids.every(id => question.answers.some(a => a.id === id))) return { ok: false, reason: 'invalid' }
      data = { choices: JSON.stringify(ids.sort()) }
      break
    }
    case 'RANKING': {
      const ids = Array.isArray(input.answerIds) ? input.answerIds.filter(id => typeof id === 'string') : []
      if (!isFullRanking(ids, question.answers)) return { ok: false, reason: 'invalid' }
      data = { choices: JSON.stringify(ids) }
      break
    }
    case 'ESTIMATE': {
      if (typeof input.value !== 'number' || !Number.isFinite(input.value) || Math.abs(input.value) > MAX_ABS_NUMBER) return { ok: false, reason: 'invalid' }
      data = { numberValue: input.value }
      break
    }
    case 'GUESS': {
      // Mehr Ja-Stimmen als Teilnehmende gibt es nicht - ein Tippfehler (55 statt 5) träfe sonst alle ohne Antwort mit.
      const value = input.value
      if (typeof input.yes !== 'boolean' || typeof value !== 'number' || !Number.isInteger(value) || value < 0) return { ok: false, reason: 'invalid' }
      if (value > await prisma.livePlayer.count({ where: { sessionId } })) return { ok: false, reason: 'invalid' }
      data = { numberValue: value }
      break
    }
    case 'WORDCLOUD':
    case 'TEXT': {
      const word = typeof input.text === 'string' ? (question.kind === 'TEXT' ? cleanTextAnswer : cleanWord)(input.text) : null
      if (!word) return { ok: false, reason: 'invalid' }
      data = { text: word.text, textKey: word.key }
      break
    }
  }

  let points = 0
  if (isQuiz(question) && question.kind !== 'GUESS') {
    if (question.kind === 'ESTIMATE') points = estimatePoints(data.numberValue as number, question.target!, question.tolerance)
    else points = pointsFor(isCorrectResponse(question, { answerId: data.answerId ?? null, choices: data.choices ?? null, numberValue: null, text: data.text ?? null, judgedCorrect: null }), elapsedMs, question.timeLimit)
  }

  try {
    // Zusammen, damit ein Doppelklick nicht zweimal Ja zählt: Scheitert die Antwort (P2002), zählt auch das Ja nicht.
    await prisma.$transaction([
      prisma.liveResponse.create({ data: { ...data, questionId: question.id, playerId: player.id, elapsedMs, points } }),
      ...(question.kind === 'GUESS' && input.yes === true ? [prisma.liveQuestion.update({ where: { id: question.id }, data: { yesCount: { increment: 1 } } })] : [])
    ])
  } catch (error) {
    // Schon geantwortet (Doppelklick, zweiter Tab) - die erste Antwort bleibt.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
    return { ok: true }
  }

  notifyLive(sessionId, 'activity')
  await settleQuestion(sessionId)
  return { ok: true }
}
