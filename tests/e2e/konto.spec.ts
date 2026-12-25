import { expect, test, type Page } from '@playwright/test'
import { BASE_URL, KONTO_PORT } from '../../playwright.config'
import { createAccount, createPoll, login, openSection, pageAlert, prisma, unique, uniqueEmail } from './helpers'
import { setIdentity, SUITE_TOOLS } from './suite-server'

// Umzug der Teilnehmendenkonten von rsvp-app zum Tool Konto (Idee N20 in suite-kit): Die dritte Instanz aus
// playwright.config.ts nimmt Teilnehmende nur noch von Tool D an (`staff: false`), Tool A bleibt für
// Verwaltungskonten. Gleiche Datenbank wie die erste Instanz, bei der alles beim Alten ist.

const KONTO = `http://127.0.0.1:${KONTO_PORT}`
const { a, c, d } = SUITE_TOOLS

const vote = (page: Page, option: string, button: string) =>
  page.getByRole('radio', { name: option }).check().then(() => page.getByRole('button', { name: button }).click())

async function participantLogin(page: Page, origin: string, pollId: string, label: string) {
  await page.goto(`${origin}/${pollId}`)
  await page.getByRole('link', { name: `Mit deinem Konto bei ${label} abstimmen` }).click()
  await page.waitForURL(url => url.origin === origin && url.pathname === `/${pollId}`)
}

test.afterEach(() => {
  setIdentity('a', null)
  setIdentity('d', null)
})

test('Umzug: umgeschriebener Anbieter, dieselbe Kennung - dieselbe Person, dieselbe Stimme', async ({ page, browser }) => {
  const owner = await createAccount()
  const poll = await createPoll(owner.id, { voterIdentity: 'ACCOUNT', showVoterNames: true })
  const kim = { sub: `paarweise-${unique()}`, email: uniqueEmail('kim'), name: 'Kim' }

  setIdentity('a', kim)
  const before = await (await browser.newContext()).newPage()
  await participantLogin(before, new URL(BASE_URL).origin, poll.id, a.label)
  await vote(before, 'Pizza', 'Abstimmen')
  await expect(before.getByText('Pizza ✓')).toBeVisible()
  await before.context().close()

  await prisma.participant.update({ where: { issuer_subject: { issuer: a.origin, subject: kim.sub } }, data: { issuer: d.origin } })

  setIdentity('d', kim)
  await page.goto(`${KONTO}/${poll.id}`)
  await expect(page.getByRole('link', { name: `Mit deinem Konto bei ${a.label} abstimmen` })).toHaveCount(0)
  await participantLogin(page, KONTO, poll.id, d.label)
  await expect(page.getByText(`Du stimmst mit deinem Konto bei ${d.label} ab: Kim`)).toBeVisible()
  await expect(page.getByText('Pizza ✓')).toBeVisible()
  await vote(page, 'Sushi', 'Auswahl speichern')
  await expect(page.getByText('Sushi ✓')).toBeVisible()
  expect(await prisma.vote.count({ where: { pollId: poll.id } })).toBe(1)
  expect(await prisma.participant.count({ where: { subject: kim.sub } })).toBe(1)

  // Kein Verwaltungskonto, kein Weg in die Verwaltung
  expect(await prisma.user.count({ where: { email: kim.email } })).toBe(0)
  await page.goto(`${KONTO}/meine-abstimmungen`)
  await expect(page).toHaveURL(/\/anmelden/)
})

test('Doppelt geladener Rücksprung: angemeldet ohne Fehlermeldung, sonst Fehlermeldung und keine Sitzung', async ({ page }) => {
  const owner = await createAccount()
  const poll = await createPoll(owner.id, { voterIdentity: 'ACCOUNT' })
  const sub = `paarweise-${unique()}`
  setIdentity('d', { sub, email: uniqueEmail('kim'), name: 'Kim' })
  let callback = ''
  page.on('request', request => { if (request.url().includes('/api/suite/callback?')) callback = request.url() })
  await participantLogin(page, KONTO, poll.id, d.label)
  expect(callback).toContain(`${KONTO}/api/suite/callback?`)

  const sessions = () => prisma.participantSession.count({ where: { participant: { subject: sub } } })
  await page.goto(callback)
  await expect(page).toHaveURL(`${KONTO}/`)
  expect(await sessions()).toBe(1)

  await page.context().clearCookies()
  await page.goto(callback)
  await expect(page).toHaveURL(/\/anmelden\?error=sso/)
  expect(await sessions()).toBe(1)

  // Mit Verwaltungskonto angemeldet: zu den eigenen Abstimmungen
  await login(page, owner.email)
  await page.goto(callback.replace(KONTO, new URL(BASE_URL).origin))
  await expect(page).toHaveURL(/\/meine-abstimmungen$/)
})

test('Anbieter nur für Teilnehmende: kein Login für Verwaltungskonten, kein Verknüpfen, auch nicht nachgebaut', async ({ page }) => {
  const admin = await createAccount('ADMIN')
  const sub = `paarweise-${unique()}`
  setIdentity('d', { sub, email: admin.email, role: 'ADMIN' })
  await page.goto(`${KONTO}/anmelden`)
  await expect(page.getByRole('link', { name: new RegExp(a.label) })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(`${d.label}|${c.label}`) })).toHaveCount(0)
  await page.goto(`${KONTO}/api/suite/login?idp=${encodeURIComponent(d.origin)}`)
  await expect(page).toHaveURL(/\/anmelden\?error=sso/)

  await login(page, admin.email)
  await page.goto(`${KONTO}/konto`)
  await expect(page.getByRole('heading', { name: 'Mein Konto' })).toBeVisible()
  await expect(page.getByText(new RegExp(`${d.label}|${c.label}`))).toHaveCount(0)
  await page.goto(`${KONTO}/api/suite/login?mode=link&idp=${encodeURIComponent(d.origin)}`)
  await expect(page).toHaveURL(/\/konto\?error=sso/)
  expect(await prisma.externalIdentity.count({ where: { issuer: d.origin } })).toBe(0)

  // Die Einstellungen nennen den neuen Weg für Gäste
  const poll = await createPoll(admin.id)
  await page.goto(`${KONTO}/${poll.id}/verwalten/bearbeiten`)
  await openSection(page, 'wer')
  await expect(page.locator('label').filter({ has: page.locator('input[value="ACCOUNT"]') })).toContainText(`Teilnehmendenkonto bei ${d.label} oder ${c.label} an`)
})

test('Anbieter nicht erreichbar: Hinweis auf der Abstimmung, sonst läuft alles weiter', async ({ page }) => {
  const owner = await createAccount()
  const poll = await createPoll(owner.id, { voterIdentity: 'ACCOUNT' })
  await participantLogin(page, KONTO, poll.id, c.label)
  await expect(page).toHaveURL(/hinweis=anbieter-nicht-erreichbar/)
  await expect(pageAlert(page)).toContainText('nicht erreichbar')
  const open = await createPoll(owner.id)
  await page.goto(`${KONTO}/${open.id}`)
  await vote(page, 'Pizza', 'Abstimmen')
  await expect(page.getByText('Pizza ✓')).toBeVisible()
})
