import { createHmac } from 'node:crypto'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { BASE_URL, createAccount, login, openSection, prisma, unique, uniqueIp } from './helpers'
import { TEST_RSVP_SECRET } from '../../playwright.config'
import { setRoster } from './rsvp-server'
import { allEvents, eventsFor, TICKER_ORIGIN } from './ticker-server'

// Live-Ticker (app/lib/ticker.ts, ticker/docs/KONZEPT.md Abschnitt 15): Die Sitzung meldet verknüpften Tickern
// Abstimmungen, Ergebnisse (nur Summen) und Wechsel der Beschlussfähigkeit; die Tafel zeigt die neuesten Beiträge.
// Den Ticker spielt tests/e2e/ticker-server.ts, rsvp-app (Anwesenheit) tests/e2e/rsvp-server.ts.

function sign(payload: object): string {
  const part = Buffer.from(JSON.stringify({ aud: new URL(BASE_URL).origin, iat: Math.floor(Date.now() / 1000), ...payload })).toString('base64url')
  return `${part}.${createHmac('sha256', TEST_RSVP_SECRET).update(part).digest('base64url')}`
}
const subject = () => createHmac('sha256', 'x').update(unique()).digest('base64url')
const tickerId = () => `cmticker${unique().toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 30)

async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: 'de-DE', extraHTTPHeaders: { 'x-forwarded-for': uniqueIp() } })
  return context.newPage()
}

async function member(browser: Browser, assembly: { id: string; rsvpEventId: string | null }, name: string, sub: string) {
  const page = await newPage(browser)
  const token = sign({ typ: 'assembly-access', assemblyId: assembly.id, eventId: assembly.rsvpEventId, sub, name, exp: Math.floor(Date.now() / 1000) + 600 })
  await page.goto(`/sitzung/${assembly.id}/beitreten?verify=${encodeURIComponent(token)}`)
  await expect(page.getByText(`Angemeldet als ${name}`)).toBeVisible()
  return page
}

test('Live-Ticker verknüpfen: nur Links des eingerichteten Tickers, eigener Link zum Eintragen dort, Spalte für die Tafel', async ({ page }) => {
  const owner = await createAccount()
  const assembly = await prisma.assembly.create({ data: { title: `Sitzung ${unique()}`, ownerId: owner.id } })
  await login(page, owner.email)
  await page.goto(`/sitzung/${assembly.id}/verwalten`)
  await openSection(page, 'ticker')
  await expect(page.getByTestId('assembly-own-link')).toHaveText(`${BASE_URL}/sitzung/${assembly.id}/verwalten`)

  await page.getByLabel('Ticker, die Meldungen bekommen').fill('https://boese.example/admin/ticker/cmticker000000001')
  await page.getByRole('button', { name: 'Live-Ticker speichern' }).click()
  await expect(page.getByText('Erwartet wird je Zeile der Link aus der Verwaltung eines Tickers')).toBeVisible()

  const id = tickerId()
  await openSection(page, 'ticker')
  await page.getByLabel('Ticker, die Meldungen bekommen').fill(`${TICKER_ORIGIN}/admin/ticker/${id}/quellen\n${TICKER_ORIGIN}/admin/ticker/${id}`)
  await page.getByLabel('Spalte „Ticker“ auf der Tafel').fill('https://boese.example/sitzung-live')
  await page.getByRole('button', { name: 'Live-Ticker speichern' }).click()
  await expect(page.getByText('Spalte auf der Tafel: Erwartet wird')).toBeVisible()

  await openSection(page, 'ticker')
  await page.getByLabel('Ticker, die Meldungen bekommen').fill(`${TICKER_ORIGIN}/admin/ticker/${id}/quellen\n${TICKER_ORIGIN}/admin/ticker/${id}`)
  await page.getByLabel('Spalte „Ticker“ auf der Tafel').fill(`${TICKER_ORIGIN}/geschuetzt/tafel?k=geheim-1234`)
  await page.getByRole('button', { name: 'Live-Ticker speichern' }).click()
  await expect(page.getByText('Live-Ticker gespeichert.')).toBeVisible()
  const stored = await prisma.assembly.findUniqueOrThrow({ where: { id: assembly.id } })
  expect(stored.tickerLinks).toEqual({ tickerIds: [id] })
  expect(stored.tickerViewUrl).toBe(`${TICKER_ORIGIN}/geschuetzt?k=geheim-1234`)
  await openSection(page, 'ticker')
  await expect(page.getByLabel('Ticker, die Meldungen bekommen')).toHaveValue(`${TICKER_ORIGIN}/admin/ticker/${id}`)

  // Leeren löst die Verknüpfung
  await page.getByLabel('Ticker, die Meldungen bekommen').fill('')
  await page.getByLabel('Spalte „Ticker“ auf der Tafel').fill('')
  await page.getByRole('button', { name: 'Live-Ticker speichern' }).click()
  // Die Meldung steht noch vom vorigen Speichern da - deshalb auf den gespeicherten Stand warten.
  await expect.poll(() => prisma.assembly.findUniqueOrThrow({ where: { id: assembly.id }, select: { tickerLinks: true, tickerViewUrl: true } })).toEqual({ tickerLinks: null, tickerViewUrl: null })
})

test('Meldungen an den Ticker: Abstimmung, Ergebnis nur als Summen, Wechsel der Beschlussfähigkeit, Löschen nimmt zurück', async ({ browser }) => {
  const owner = await createAccount()
  const id = tickerId()
  const assembly = await prisma.assembly.create({
    data: { title: `Sitzung ${unique()}`, ownerId: owner.id, rsvpEventId: `ev${unique()}`, quorum: 2, secretDefault: false, majorityDefault: 'SIMPLE', tickerLinks: { tickerIds: [id] } }
  })
  const [ida, jan] = [subject(), subject()]
  setRoster(assembly.id, { present: [ida], members: 5 })
  const idaPhone = await member(browser, assembly, 'Ida Geheimname', ida)
  const admin = await newPage(browser)
  await login(admin, owner.email)

  // Zu Beginn nicht beschlussfähig: gemerkt, aber nicht gemeldet (wäre Lärm)
  await admin.goto(`/sitzung/${assembly.id}/verwalten`)
  await expect.poll(async () => (await prisma.assembly.findUniqueOrThrow({ where: { id: assembly.id } })).tickerQuorumMet).toBe(false)
  expect(eventsFor(id)).toEqual([])

  // Abstimmung starten (namentlich) → vote-opened
  await admin.getByLabel('Antrag bzw. Frage').fill('Antrag Grillfest')
  await admin.getByRole('button', { name: 'Abstimmung starten' }).click()
  await expect(admin.getByText('Abstimmung gestartet')).toBeVisible()
  const poll = await prisma.poll.findFirstOrThrow({ where: { assemblyId: assembly.id, title: 'Antrag Grillfest' } })
  await expect.poll(() => eventsFor(id).map(e => e.kind)).toEqual(['vote-opened'])
  expect(eventsFor(id)[0]).toMatchObject({ source: { type: 'assembly', id: assembly.id }, ref: `poll:${poll.id}:opened`, data: { title: 'Antrag Grillfest', secret: false } })

  // Jan kommt dazu → beschlussfähig, einmal gemeldet (auch wenn mehrere Ansichten den Stand sehen)
  setRoster(assembly.id, { present: [ida, jan], members: 5 })
  await admin.waitForTimeout(5500)
  await admin.reload()
  await idaPhone.reload()
  await expect.poll(() => eventsFor(id).filter(e => e.kind === 'quorum').length).toBe(1)
  await idaPhone.reload()
  await admin.reload()
  expect(eventsFor(id).find(e => e.kind === 'quorum')).toMatchObject({ data: { present: 2, required: 2, met: true } })

  // Ida stimmt namentlich mit Ja; nach dem Schließen nur Summen, kein Name
  await idaPhone.reload()
  const ballot = idaPhone.getByTestId('assembly-ballot').filter({ hasText: 'Antrag Grillfest' })
  await ballot.getByLabel('Ja').check()
  await ballot.getByRole('button', { name: 'Abstimmen' }).click()
  await expect(ballot).toContainText('Deine Stimme ist abgegeben.')
  await admin.goto(`/sitzung/${assembly.id}/verwalten`)
  await admin.getByTestId('open-polls').locator('li').filter({ hasText: 'Antrag Grillfest' }).getByRole('button', { name: 'Schließen' }).click()
  await expect(admin.getByTestId('closed-polls')).toContainText('Antrag Grillfest')
  await expect.poll(() => eventsFor(id).filter(e => e.kind === 'vote-closed').length).toBe(1)
  expect(eventsFor(id).find(e => e.kind === 'vote-closed')).toMatchObject({
    ref: `poll:${poll.id}:closed`,
    data: { title: 'Antrag Grillfest', options: [{ label: 'Ja', votes: 1 }, { label: 'Nein', votes: 0 }, { label: 'Enthaltung', votes: 0 }], voters: 1, rule: 'einfache Mehrheit', outcome: 'adopted' }
  })
  for (const event of eventsFor(id)) expect(JSON.stringify(event)).not.toContain('Ida')

  // Jan geht → nicht mehr beschlussfähig, gemeldet
  setRoster(assembly.id, { present: [ida], members: 5 })
  await admin.waitForTimeout(5500)
  await admin.reload()
  await expect.poll(() => eventsFor(id).filter(e => e.kind === 'quorum').map(e => (e.data as { met: boolean }).met)).toEqual([true, false])

  // Abstimmung löschen → Beginn und Ergebnis zurücknehmen
  const second = await prisma.poll.create({ data: { title: 'Antrag Versehen', ownerId: owner.id, assemblyId: assembly.id, voterIdentity: 'ASSEMBLY', resultsVisibility: 'AFTER_CLOSE', options: { create: [{ label: 'Ja', position: 0 }, { label: 'Nein', position: 1 }] } } })
  await admin.goto(`/sitzung/${assembly.id}/verwalten`)
  admin.once('dialog', dialog => dialog.accept())
  await admin.getByTestId('open-polls').locator('li').filter({ hasText: 'Antrag Versehen' }).getByRole('button', { name: 'Löschen' }).click()
  await expect.poll(() => prisma.poll.count({ where: { id: second.id } })).toBe(0)
  await expect(admin.getByText('Antrag Versehen')).toHaveCount(0)
  await expect.poll(() => eventsFor(id).filter(e => e.kind === 'retract').map(e => e.ref)).toEqual([`poll:${second.id}:opened`, `poll:${second.id}:closed`])
})

test('Ohne verknüpften Ticker meldet die Sitzung nichts', async ({ page }) => {
  const owner = await createAccount()
  const assembly = await prisma.assembly.create({ data: { title: `Sitzung ${unique()}`, ownerId: owner.id, rsvpEventId: `ev${unique()}`, quorum: 1 } })
  setRoster(assembly.id, { present: [subject()], members: 3 })
  await login(page, owner.email)
  await page.goto(`/sitzung/${assembly.id}/verwalten`)
  await page.getByLabel('Antrag bzw. Frage').fill('Antrag still')
  await page.getByRole('button', { name: 'Abstimmung starten' }).click()
  await expect(page.getByText('Abstimmung gestartet')).toBeVisible()
  await page.waitForTimeout(1000)
  expect(allEvents().some(event => event.source.id === assembly.id)).toBe(false)
  expect((await prisma.assembly.findUniqueOrThrow({ where: { id: assembly.id } })).tickerQuorumMet).toBeNull()
})

test('Tafel: Spalte „Ticker“ mit den drei neuesten Beiträgen als Text, ohne erreichbaren Ticker keine Spalte', async ({ browser }) => {
  const owner = await createAccount()
  const boardKey = `tafel${unique().replace(/[^a-zA-Z0-9]/g, '')}`
  const assembly = await prisma.assembly.create({ data: { title: `Sitzung ${unique()}`, ownerId: owner.id, boardKey, tickerViewUrl: `${TICKER_ORIGIN}/geschuetzt?k=geheim-1234` } })
  const board = await newPage(browser)
  await board.goto(`/sitzung/${assembly.id}/tafel?k=${boardKey}`)
  const column = board.getByTestId('board-ticker')
  await expect(column.locator('li')).toHaveCount(3)
  await expect(column.locator('li').nth(0)).toContainText('Pause bis 19:30 _jetzt_')
  await expect(column.locator('li').nth(0)).toContainText('AB')
  await expect(column.locator('li').nth(0).locator('a, strong')).toHaveCount(0)
  await expect(column.locator('li').nth(1)).toContainText('✅ Antrag 1 angenommen: 3 Ja · 0 Nein · 0 Enthaltung')
  await expect(column.locator('li').nth(2)).toContainText('📷 Blick in den Saal')
  await expect(column).not.toContainText('Älter')
  await expect(board.getByLabel('Uhrzeit')).toHaveText(/^\d{2}:\d{2}$/)

  // Falscher Schlüssel beim Ticker (404): keine Spalte, die Tafel läuft weiter
  await prisma.assembly.update({ where: { id: assembly.id }, data: { tickerViewUrl: `${TICKER_ORIGIN}/geschuetzt?k=falsch-12345` } })
  await board.reload()
  await expect(board.getByRole('heading', { name: assembly.title })).toBeVisible()
  await expect(board.getByTestId('board-ticker')).toHaveCount(0)
})
