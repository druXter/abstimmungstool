import { prisma } from './helpers'
import { startSuiteServers } from './suite-server'
import { startMailServer } from './mail-server'
import { startPushServer } from './push-server'
import { startRsvpServer } from './rsvp-server'
import { startZeitplanServer } from './zeitplan-server'
import { startAiServer } from './ai-server'
import { startTickerServer } from './ticker-server'
import { rmSync } from 'node:fs'
import { BASE_URL, KONTO_PORT } from '../../playwright.config'

/**
 * Läuft nach dem Start des Servers (dessen Befehl hat die Datenbank bereits frisch angelegt).
 * Startet die Test-Doppel anderer Tools der Suite (tests/e2e/suite-server.ts) und einen
 * Mail- und einen Push-Dienst sowie rsvp-app (tests/e2e/mail-server.ts, push-server.ts,
 * rsvp-server.ts), OpenAI (ai-server.ts) und den Live-Ticker (ticker-server.ts); die
 * zurückgegebene Funktion beendet sie am Ende.
 */
export default async function globalSetup() {
  const suiteServers = await startSuiteServers([new URL(BASE_URL).origin, `http://127.0.0.1:${KONTO_PORT}`])
  rmSync('.e2e/mails.jsonl', { force: true })
  rmSync('.e2e/push.jsonl', { force: true })
  rmSync('.e2e/rsvp.jsonl', { force: true })
  rmSync('.e2e/rsvp-scenario.json', { force: true })
  rmSync('.e2e/zeitplan-views.json', { force: true })
  const mailServer = await startMailServer()
  const pushServer = await startPushServer()
  const rsvpServer = await startRsvpServer()
  const zeitplanServer = await startZeitplanServer()
  const aiServer = await startAiServer()
  const tickerServer = await startTickerServer()
  await prisma.user.deleteMany()
  await prisma.loginThrottle.deleteMany()
  await prisma.$disconnect()
  return async () => {
    for (const server of [...suiteServers, mailServer, pushServer, rsvpServer, zeitplanServer, aiServer, tickerServer]) await new Promise<void>(resolve => server.close(() => resolve()))
  }
}
