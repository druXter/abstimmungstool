import { expect, test, type Page } from '@playwright/test'
import { BASE_URL, login, pageAlert, PASSWORD, prisma, unique, uniqueEmail, uniqueIp } from './helpers'
import { linkIn, mailsTo, REJECTED_DOMAIN, waitForMail } from './mail-server'
import { setIdentity, SUITE_TOOLS } from './suite-server'

// Erstes Passwort für Konten, die sich bisher nur über ein anderes Tool anmelden (requestFirstPassword).

/** Konto ohne Passwort, angemeldet über Tool A, auf /konto. */
async function federatedAccount(page: Page, email = uniqueEmail('ohne-passwort')) {
  await page.context().clearCookies()
  const sub = `konto-${unique()}`
  const account = await prisma.user.create({
    data: { email, role: 'ADMIN', identities: { create: { issuer: SUITE_TOOLS.a.origin, subject: sub } } }
  })
  setIdentity('a', { sub, email, name: 'Person ohne Passwort', role: 'CREATOR' })
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': uniqueIp() })
  await page.goto('/anmelden')
  await page.getByRole('link', { name: `Mit ${SUITE_TOOLS.a.label} anmelden` }).click()
  await page.waitForURL(url => url.origin === new URL(BASE_URL).origin && !url.pathname.startsWith('/api/suite') && url.pathname !== '/anmelden')
  await page.goto('/konto')
  return account
}

const requestLink = (page: Page) => page.getByRole('button', { name: 'Link zuschicken' }).click()

test.afterEach(() => setIdentity('a', null))

test('Link per Mail, danach Anmeldung mit eigenem Passwort - auch für Admins', async ({ page, browser }) => {
  const account = await federatedAccount(page)
  await expect(page.getByRole('heading', { name: 'Passwort ändern' })).toHaveCount(0)
  await requestLink(page)
  await expect(page.getByText(`Link verschickt an ${account.email}`)).toBeVisible()

  const mail = await waitForMail(account.email)
  expect(mail).toContain('Passwort festlegen - Abstimmungstool')

  const other = await browser.newContext()
  const fresh = await other.newPage()
  await fresh.goto(linkIn(mail, `${BASE_URL}/passwort-zuruecksetzen?token=`))
  await expect(fresh.getByRole('heading', { name: 'Passwort festlegen' })).toBeVisible()
  await fresh.locator('input[name=password]').fill(PASSWORD)
  await fresh.locator('input[name=passwordConfirm]').fill(PASSWORD)
  await fresh.getByRole('button', { name: 'Passwort speichern' }).click()
  await expect(fresh.getByText('Dein Passwort wurde gesetzt')).toBeVisible()

  // Die Sitzung über das andere Tool ist beendet, die Verknüpfung bleibt, das Passwort gilt.
  await page.goto('/konto')
  expect(new URL(page.url()).pathname).toBe('/anmelden')
  expect(await prisma.externalIdentity.count({ where: { userId: account.id } })).toBe(1)
  await login(fresh, account.email)
  await fresh.goto('/konto')
  await expect(fresh.getByRole('heading', { name: 'Passwort ändern' })).toBeVisible()
  await expect(fresh.getByRole('button', { name: 'Link zuschicken' })).toHaveCount(0)
  await other.close()
})

test('höchstens drei Links je Stunde', async ({ page }) => {
  const account = await federatedAccount(page)
  for (let i = 0; i < 3; i++) {
    await page.goto('/konto')
    await requestLink(page)
    await expect(page.getByText('Link verschickt an')).toBeVisible()
  }
  await page.goto('/konto')
  await requestLink(page)
  await expect(pageAlert(page)).toContainText('schon mehrere Links')
  expect(mailsTo(account.email)).toHaveLength(3)
})

test('kein Link mehr, sobald es ein Passwort gibt - auch nicht aus einer noch offenen Seite', async ({ page }) => {
  const account = await federatedAccount(page)
  await prisma.user.update({ where: { id: account.id }, data: { passwordHash: 'gesetzt' } })
  await requestLink(page)
  await expect(page.getByRole('heading', { name: 'Passwort ändern' })).toBeVisible()
  expect(mailsTo(account.email)).toHaveLength(0)
  expect((await prisma.user.findUniqueOrThrow({ where: { id: account.id } })).resetTokenHash).toBeNull()
})

test('gescheiterter Versand wird gemeldet; ohne Anmeldung passiert nichts', async ({ page }) => {
  await federatedAccount(page, `ohne-passwort-${unique()}@${REJECTED_DOMAIN}`)
  await requestLink(page)
  await expect(pageAlert(page)).toContainText('Die Mail konnte nicht verschickt werden')

  await page.goto('/konto')
  await page.context().clearCookies()
  await requestLink(page)
  await page.waitForURL(url => url.pathname === '/anmelden')
})
