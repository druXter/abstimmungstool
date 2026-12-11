import { createServer, type Server } from 'node:http'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { verifyTickerEvent, type TickerEvent } from 'suite-kit'

// Test-Doppel des Live-Tickers (ticker.spec.ts):
// - POST /api/sources/event nimmt Meldungen an, antwortet 200 und hängt den Rohinhalt als Zeile an eine Datei (wie
//   push-server.ts). Die Tests prüfen Signatur und Inhalt selbst (eventsFor).
// - GET /api/view/<slug> liefert Beiträge wie der Polling-Endpunkt des Tickers: „sitzung-live“ offen, „geschuetzt“ nur
//   mit ?k=geheim-1234, sonst 404.

export const TICKER_PORT = 2646
export const TICKER_ORIGIN = `http://127.0.0.1:${TICKER_PORT}`
export const TEST_TICKER_SECRET = 'e2e-abstimmungstool-ticker-secret-0123456789'
const TICKER_FILE = join('.e2e', 'ticker.jsonl')

const PAYLOAD = {
  ticker: { title: 'Sitzung live', description: '', status: 'LIVE', startedAt: null, endedAt: null },
  matches: [],
  pinned: null,
  posts: [
    { id: 'p4', kind: 'TEXT', body: '**Pause** bis [19:30](https://example.test) \\_jetzt\\_', image: null, match: null, score: null, minute: '', author: 'AB', at: '2026-12-11T18:20:00Z', backdated: false, important: true, pinned: false, edited: null },
    { id: 'p3', kind: 'AUTO', body: '✅ **Antrag 1** angenommen: 3 Ja · 0 Nein · 0 Enthaltung', image: null, match: null, score: null, minute: '', author: '🗳️ Abstimmung', at: '2026-12-11T18:10:00Z', backdated: false, important: false, pinned: false, edited: null },
    { id: 'p2', kind: 'TEXT', body: '', image: { url: '/bild/x', width: 10, height: 10, alt: 'Blick in den Saal' }, match: null, score: null, minute: '', author: null, at: '2026-12-11T18:05:00Z', backdated: false, important: false, pinned: false, edited: null },
    { id: 'p1', kind: 'TEXT', body: 'Älter, nicht mehr auf der Tafel', image: null, match: null, score: null, minute: '', author: null, at: '2026-12-11T18:00:00Z', backdated: false, important: false, pinned: false, edited: null }
  ],
  more: false
}

export function startTickerServer(): Promise<Server> {
  mkdirSync('.e2e', { recursive: true })
  rmSync(TICKER_FILE, { force: true })
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', TICKER_ORIGIN)
    if (request.method === 'GET') {
      const slug = url.pathname.match(/^\/api\/view\/([^/]+)$/)?.[1]
      const allowed = slug === 'sitzung-live' || (slug === 'geschuetzt' && url.searchParams.get('k') === 'geheim-1234')
      if (!allowed) return response.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":"not-found"}')
      return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(PAYLOAD))
    }
    const chunks: Buffer[] = []
    request.on('data', chunk => chunks.push(chunk))
    request.on('end', () => {
      appendFileSync(TICKER_FILE, `${JSON.stringify({ path: request.url, at: Date.now(), body: Buffer.concat(chunks).toString('utf8') })}\n`)
      response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"status":"created"}')
    })
  })
  return new Promise(resolve => server.listen(TICKER_PORT, '127.0.0.1', () => resolve(server)))
}

/** Alle gültig signierten Meldungen an einen Ticker, in der Reihenfolge des Eingangs. Ungültige: Fehler im Test. */
export function eventsFor(tickerId: string): TickerEvent[] {
  return allEvents().filter(event => event.tickerId === tickerId)
}

/** Alle Meldungen an irgendeinen Ticker. */
export function allEvents(): TickerEvent[] {
  if (!existsSync(TICKER_FILE)) return []
  return readFileSync(TICKER_FILE, 'utf8').trim().split('\n').filter(Boolean)
    .map(line => JSON.parse(line) as { path: string; at: number; body: string })
    .map(({ path, at, body }) => {
      if (path !== '/api/sources/event') throw new Error(`Meldung an falschen Pfad: ${path}`)
      // Geprüft zur Zeit des Eingangs - wie der Ticker es täte (Meldungen gelten nur zwei Minuten).
      const result = verifyTickerEvent(body, { audience: TICKER_ORIGIN, secret: TEST_TICKER_SECRET, now: new Date(at) })
      if (!result.ok) throw new Error(`Ungültige Meldung: ${result.reason}`)
      return result.event
    })
}
