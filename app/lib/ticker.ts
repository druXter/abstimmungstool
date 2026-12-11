// app/lib/ticker.ts
//
// Live-Ticker (ticker/docs/KONZEPT.md Abschnitt 6 und 15): Eine Sitzung meldet verknüpften Tickern, wenn eine
// Abstimmung beginnt, ihr Ergebnis und wenn die Beschlussfähigkeit wechselt - über den Vertrag `ticker-event` aus
// suite-kit. Eigenes Secret TICKER_SECRET (= ABSTIMMUNGSTOOL_TICKER_SECRET im Ticker, mindestens 32 Zeichen) und
// TICKER_BASE_URL. Fehlt eines davon, ist die Anbindung aus - die Sitzung läuft unverändert.
//
// Ergebnisse gehen nur als Summen je Option hinaus, auch bei namentlichen Abstimmungen: Ein Ticker ist öffentlich und
// dauerhaft, die Namen stehen nur auf Tafel und Mitgliederansicht.
//
// In die Gegenrichtung liest die Tafel die neuesten Beiträge eines Tickers über dessen öffentlichen Polling-Endpunkt
// (`/api/view/<slug>?k=…`) - wie die Tagesordnung aus dem Zeitplan (app/lib/timeline.ts): kein Secret, nichts
// gespeichert, 5 Sekunden zwischengespeichert.
import { after } from 'next/server'
import { parseTickerAdminUrl, sendTickerEvent, type TickerEvent, type TickerEventData, type VoteOutcome } from 'suite-kit'
import { prisma } from './prisma'
import { MAJORITY_RULES, verdictFor, type Verdict } from './majority'
import { loadResult } from './results'
import type { QuorumState } from './assembly'

const MIN_SECRET_LENGTH = 32
const TICKER_ID = /^[a-z0-9]{10,40}$/
/** Eine Sitzung kann mehrere Ticker beliefern (z.B. deutsch/englisch, intern/öffentlich). */
export const MAX_TICKERS = 5

export type TickerConfig = { secret: string; origin: string }

function originOf(value: string | undefined): string | null {
  try {
    const url = value ? new URL(value) : null
    return url && (url.protocol === 'https:' || url.protocol === 'http:') ? url.origin : null
  } catch {
    return null
  }
}

export function tickerConfig(): TickerConfig | null {
  const secret = process.env.TICKER_SECRET
  const origin = originOf(process.env.TICKER_BASE_URL)
  return secret && secret.length >= MIN_SECRET_LENGTH && origin ? { secret, origin } : null
}

/** Adresse des Tickers fürs Lesen (Spalte auf der Tafel) - dafür reicht TICKER_BASE_URL, das Secret braucht es nicht. */
export function tickerOrigin(): string | null {
  return originOf(process.env.TICKER_BASE_URL)
}

/** Assembly.tickerLinks (JSON { tickerIds: [...] }) → Liste der verknüpften Ticker. */
export function linkedTickerIds(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return []
  const ids = (value as Record<string, unknown>).tickerIds
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && TICKER_ID.test(id)).slice(0, MAX_TICKERS) : []
}

/** Links aus dem Formular (einer je Zeile, aus der Verwaltung des Tickers) → ids, oder die erste ungültige Zeile. */
export function parseTickerLinks(input: string, origin: string): { ids: string[] } | { invalid: string } {
  const ids: string[] = []
  for (const line of input.split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    const id = parseTickerAdminUrl(line, origin)
    if (!id) return { invalid: line.slice(0, 100) }
    if (!ids.includes(id)) ids.push(id)
  }
  return { ids }
}

export function tickerAdminUrl(origin: string, tickerId: string): string {
  return `${origin}/admin/ticker/${tickerId}`
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const KEY = /^[A-Za-z0-9_-]{8,200}$/

/**
 * Link des Tickers für die Spalte auf der Tafel: öffentliche Adresse (`<Ticker>/<slug>`) oder Tafel-Link
 * (`<Ticker>/<slug>/tafel?k=…`, für Ticker mit Zugangscode, nur fürs Team oder nur eingebettet) → `<Ticker>/<slug>`
 * mit Schlüssel, falls angegeben. Leer = keiner, undefined = ungültig.
 */
export function parseTickerViewUrl(input: string): string | null | undefined {
  const value = input.trim()
  if (!value) return null
  const origin = tickerOrigin()
  if (!origin) return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (url.origin !== origin || url.username || url.password) return undefined
  const [slug, rest, ...more] = url.pathname.split('/').filter(Boolean)
  const key = url.searchParams.get('k')
  if (!slug || slug.length > 60 || !SLUG.test(slug) || more.length > 0 || (rest && rest !== 'tafel') || (key !== null && !KEY.test(key))) return undefined
  return `${origin}/${slug}${key ? `?k=${encodeURIComponent(key)}` : ''}`
}

// --- Melden ----------------------------------------------------------------------------------------------------------

export type TickerEventInput = Omit<TickerEvent, 'tickerId' | 'source'>

const OUTCOMES: Record<Verdict['outcome'], VoteOutcome> = {
  adopted: 'adopted', rejected: 'rejected', 'no-quorum': 'no-quorum', 'quorum-unknown': 'undetermined', unknown: 'undetermined'
}

export function voteOpenedEvent(poll: { id: string; title: string; secretBallot: boolean }, at: Date): TickerEventInput {
  return { ref: `poll:${poll.id}:opened`, at, kind: 'vote-opened', data: { title: poll.title, secret: poll.secretBallot } }
}

/** Ergebnis nur als Summen je Option - Namen gibt es hier gar nicht erst. */
export function voteClosedEvent(
  poll: { id: string; title: string },
  result: { voters: number; options: { label: string; votes: number }[] },
  verdict: Verdict | null,
  at: Date
): TickerEventInput {
  const data: TickerEventData['vote-closed'] = {
    title: poll.title,
    options: result.options.map(o => ({ label: o.label, votes: o.votes })),
    voters: result.voters,
    rule: verdict ? MAJORITY_RULES[verdict.rule].short : null,
    outcome: verdict ? OUTCOMES[verdict.outcome] : null
  }
  return { ref: `poll:${poll.id}:closed`, at, kind: 'vote-closed', data }
}

/**
 * Abstimmungen geschlossen: Ergebnis melden. Gezählt wird erst nach der Antwort, und nur, was genau dieser Aufruf
 * geschlossen hat (closedAt = dieser Zeitpunkt) - wer gleichzeitig schließt, meldet nicht doppelt.
 */
export function notifyPollsClosed(assembly: { id: string; tickerLinks: unknown }, pollIds: string[], closedAt: Date): void {
  if (!tickerConfig() || linkedTickerIds(assembly.tickerLinks).length === 0 || pollIds.length === 0) return
  after(async () => {
    const polls = await prisma.poll.findMany({
      where: { id: { in: pollIds }, assemblyId: assembly.id, closedAt },
      orderBy: { createdAt: 'asc' },
      select: { id: true, title: true, assemblyMajority: true, assemblyPresent: true, assemblyMembers: true, assemblyQuorumMet: true, assemblyQuorum: true }
    })
    const events: TickerEventInput[] = []
    for (const poll of polls) {
      const result = await loadResult(poll.id)
      if (result) events.push(voteClosedEvent(poll, result, verdictFor(poll, result.options), closedAt))
    }
    await sendToTickers(assembly, events)
  })
}

/** Abstimmung gelöscht: Beginn und Ergebnis im Ticker zurücknehmen. */
export function voteDeletedEvents(pollId: string, at: Date): TickerEventInput[] {
  return ['opened', 'closed'].map(step => ({ ref: `poll:${pollId}:${step}`, at, kind: 'retract', data: {} }))
}

/**
 * Ereignisse an alle verknüpften Ticker melden - NACH der Antwort (`after`), höchstens 5 Sekunden je Meldung, ohne
 * Wiederholung. Ein langsamer oder fehlender Ticker hält die Sitzung nie auf; was nicht ankommt, trägt das Team im
 * Ticker nach (dort steht „zuletzt gemeldet“). Je Ticker in Reihenfolge, damit das Ergebnis nicht vor dem Beginn kommt.
 */
export function notifyTickers(assembly: { id: string; tickerLinks: unknown }, events: TickerEventInput[]): void {
  if (!tickerConfig() || linkedTickerIds(assembly.tickerLinks).length === 0 || events.length === 0) return
  after(() => sendToTickers(assembly, events))
}

/** Dasselbe ohne `after` - für Aufrufe, die schon nach der Antwort laufen (trackQuorum). */
async function sendToTickers(assembly: { id: string; tickerLinks: unknown }, events: TickerEventInput[]): Promise<void> {
  const config = tickerConfig()
  if (!config) return
  await Promise.all(linkedTickerIds(assembly.tickerLinks).map(async tickerId => {
    for (const item of events) {
      const event = { tickerId, source: { type: 'assembly', id: assembly.id }, ...item } as TickerEvent
      const status = await sendTickerEvent(event, { baseUrl: config.origin, secret: config.secret })
      if (status !== 200) console.warn(`[ticker] Meldung an Ticker ${tickerId} nicht angenommen (${status ?? 'nicht erreichbar'})`)
    }
  }))
}

/**
 * Wechsel der Beschlussfähigkeit erkennen (Konzept Abschnitt 6.3: „nur bei Wechsel“). rsvp-app meldet Ein- und
 * Auschecken nicht von sich aus - darum prüft jede Ansicht, die die Anwesenheit ohnehin abfragt (Sitzungsleitung,
 * Mitglieder, Tafel), den Stand gegen Assembly.tickerQuorumMet. Die bedingte Änderung sorgt dafür, dass von vielen
 * gleichzeitigen Ansichten nur eine meldet.
 *
 * Der erste Stand einer Sitzung wird nur gemerkt, wenn sie nicht beschlussfähig ist (zu Beginn ist das normal, ein
 * Beitrag „nicht beschlussfähig“ beim Öffnen wäre Lärm); ist sie es schon, wird es gemeldet. Ohne verknüpften Ticker,
 * ohne Quorum, ohne Anwesenheit aus rsvp-app oder nach dem Ende passiert nichts.
 *
 * Aufruf nach der Antwort: `after(() => trackQuorum(assembly, quorum))` - die Ansicht wartet nie auf den Ticker.
 */
export async function trackQuorum(
  assembly: { id: string; tickerLinks: unknown; closedAt: Date | null; tickerQuorumMet: boolean | null },
  state: QuorumState
): Promise<void> {
  if (assembly.closedAt || state.met === null || state.present === null || state.quorum === null) return
  if (!tickerConfig() || linkedTickerIds(assembly.tickerLinks).length === 0) return
  if (assembly.tickerQuorumMet === state.met) return
  const changed = await prisma.assembly.updateMany({
    where: { id: assembly.id, closedAt: null, OR: [{ tickerQuorumMet: null }, { tickerQuorumMet: !state.met }] },
    data: { tickerQuorumMet: state.met }
  })
  if (changed.count !== 1 || (assembly.tickerQuorumMet === null && !state.met)) return
  const at = new Date()
  await sendToTickers(assembly, [{ ref: `quorum:${at.getTime()}`, at, kind: 'quorum', data: { present: state.present, required: state.quorum, met: state.met } }])
}

// --- Lesen: Spalte „Ticker“ auf der Tafel ----------------------------------------------------------------------------

export type TickerPost = { id: string; text: string; author: string | null; at: string; important: boolean }
export type TickerColumn = { title: string; posts: TickerPost[] }

const CACHE_MS = 5000
const SHOWN = 3
const TEXT_MAX = 300
const cache = new Map<string, { at: number; column: TickerColumn | null }>()

/**
 * Markdown des Tickers → schlichter Text für die Tafel: Links werden ihr Text, Hervorhebungen und Maskierungen fallen
 * weg. React maskiert beim Anzeigen ohnehin; hier geht es nur um Lesbarkeit.
 */
export function plainText(markdown: string): string {
  // Maskierte Zeichen erst beiseitelegen, sonst hielte das Entfernen der Hervorhebungen „\_“ für eine.
  const escaped: string[] = []
  return markdown
    .replace(/\u0000/g, '')
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, (_, char: string) => `\u0000${escaped.push(char) - 1}\u0000`)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|~~|`)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\u0000(\d+)\u0000/g, (_, index: string) => escaped[Number(index)] ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' ? value.slice(0, max) : null
}

/** Antwort des Tickers → Titel und die neuesten Beiträge, jedes Feld geprüft. Rein, für Tests exportiert. */
export function parseTickerPayload(payload: unknown): TickerColumn | null {
  if (!payload || typeof payload !== 'object') return null
  const { ticker, posts } = payload as Record<string, unknown>
  const title = ticker && typeof ticker === 'object' ? text((ticker as Record<string, unknown>).title, 200) : null
  if (title === null || !Array.isArray(posts)) return null
  const parsed: TickerPost[] = []
  for (const raw of posts.slice(0, SHOWN)) {
    if (!raw || typeof raw !== 'object') return null
    const post = raw as Record<string, unknown>
    const at = text(post.at, 40)
    if (typeof post.id !== 'string' || typeof post.body !== 'string' || !at || Number.isNaN(Date.parse(at))) return null
    const image = post.image && typeof post.image === 'object' ? text((post.image as Record<string, unknown>).alt, 200) : null
    const match = post.match && typeof post.match === 'object' ? post.match as Record<string, unknown> : null
    const score = Array.isArray(post.score) && post.score.length === 2 && post.score.every(n => typeof n === 'number') ? post.score as number[] : null
    const scoreLine = match && score && typeof match.left === 'string' && typeof match.right === 'string'
      ? `${match.left.slice(0, 80)} ${score[0]}:${score[1]} ${match.right.slice(0, 80)}` : ''
    const body = [scoreLine, plainText(post.body.slice(0, 4000)), image !== null && !post.body ? `📷 ${image}` : ''].filter(Boolean).join(' – ')
    parsed.push({
      id: post.id.slice(0, 40), text: body.slice(0, TEXT_MAX), author: text(post.author, 100), at: new Date(at).toISOString(), important: post.important === true
    })
  }
  return { title, posts: parsed }
}

/** Neueste Beiträge eines Tickers (Assembly.tickerViewUrl), null wenn nicht eingerichtet, nicht erreichbar oder gesperrt. */
export async function fetchTickerColumn(viewUrl: string | null): Promise<TickerColumn | null> {
  const origin = tickerOrigin()
  if (!viewUrl || !origin) return null
  let url: URL
  try {
    url = new URL(viewUrl)
  } catch {
    return null
  }
  if (url.origin !== origin) return null
  const hit = cache.get(viewUrl)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.column

  let column: TickerColumn | null = null
  try {
    const slug = url.pathname.split('/').filter(Boolean)[0]
    const key = url.searchParams.get('k')
    const response = await fetch(`${origin}/api/view/${encodeURIComponent(slug)}${key ? `?k=${encodeURIComponent(key)}` : ''}`, {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000), cache: 'no-store', redirect: 'error'
    })
    if (response.ok) column = parseTickerPayload(await response.json())
  } catch {
    // bleibt null
  }
  if (cache.size > 200) cache.clear()
  cache.set(viewUrl, { at: Date.now(), column })
  return column
}
