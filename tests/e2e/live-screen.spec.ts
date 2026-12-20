import { expect, test, type Browser, type Page } from '@playwright/test'
import { createAccount, login, prisma, unique, uniqueIp } from './helpers'

// Live-Runden: Bildschirm (README "Live-Runden", LiveSession.screenKey) - die Leinwand für den TV ohne Anmeldung und
// ohne Knöpfe, gesteuert von einer Leinwand auf einem anderen Gerät.

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')

async function createLive(ownerId: string) {
  return prisma.liveSession.create({
    data: {
      title: `Silvester ${unique()}`,
      ownerId,
      pin: String(100_000 + Math.floor(Math.random() * 900_000)),
      questions: {
        create: [
          { position: 0, text: 'Wo feiern wir?', kind: 'CHOICE', timeLimit: null, answers: { create: [{ position: 0, label: 'Hütte', isCorrect: true }, { position: 1, label: 'Stadt', isCorrect: false }] } },
          { position: 1, text: 'Ein Wort für 2026?', kind: 'WORDCLOUD', timeLimit: null }
        ]
      }
    }
  })
}

async function guest(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: 'de-DE', extraHTTPHeaders: { 'x-forwarded-for': uniqueIp() } })
  return context.newPage()
}

async function joinAs(browser: Browser, pin: string, nickname: string): Promise<Page> {
  const page = await guest(browser)
  await page.goto(`/live?pin=${pin}`)
  await page.getByLabel('Spitzname').fill(nickname)
  await page.getByRole('button', { name: /Los geht/ }).click()
  await expect(page.getByText(`Du bist dabei, ${nickname}!`)).toBeVisible()
  return page
}

async function screenLink(page: Page, liveId: string): Promise<string> {
  await page.goto(`/live/${liveId}/verwalten`)
  await expect(page.getByRole('textbox', { name: 'Bildschirm-Link' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Bildschirm-Link erzeugen' }).click()
  await expect(page.getByText('Bildschirm-Link erzeugt')).toBeVisible()
  const link = await page.getByRole('textbox', { name: 'Bildschirm-Link' }).inputValue()
  await expect(page.getByRole('link', { name: 'Bildschirm ↗' })).toHaveAttribute('href', link)
  return link
}

test('Bildschirm: ohne Anmeldung, ohne Knöpfe, zieht mit der Leinwand mit', async ({ page, browser }) => {
  const owner = await createAccount()
  const live = await createLive(owner.id)
  const image = await prisma.liveImage.create({ data: { sessionId: live.id, type: 'image/png', data: PNG } })
  await prisma.liveQuestion.updateMany({ where: { sessionId: live.id, position: 0 }, data: { imageId: image.id } })
  await login(page, owner.email)
  const link = await screenLink(page, live.id)
  expect(link).toMatch(new RegExp(`/live/${live.id}/bildschirm\\?k=[A-Za-z0-9_-]{43}$`))

  const tv = await guest(browser)
  const response = await tv.goto(link)
  expect(response!.headers()['referrer-policy']).toBe('no-referrer')
  expect(response!.headers()['cache-control']).toContain('no-store')
  await expect(tv.getByLabel('PIN')).toHaveText(live.pin!.replace(/(\d{3})(\d{3})/, '$1 $2'))
  await expect(tv.getByRole('img', { name: 'QR-Code zum Beitreten' })).toBeVisible()
  await expect(tv.getByRole('button', { name: 'Vollbild' })).toBeVisible()
  await expect(tv.getByRole('button', { name: 'Starten' })).toHaveCount(0)
  await expect(tv.getByRole('button', { name: 'Beitritt sperren' })).toHaveCount(0)
  await expect(tv.getByRole('link', { name: 'Verwaltung' })).toHaveCount(0)

  // Beitritt erscheint auf dem Bildschirm, der Name ist kein Knopf zum Entfernen
  const anna = await joinAs(browser, live.pin!, 'Anna')
  await expect(tv.getByLabel('Teilnehmende').getByText('Anna')).toBeVisible()
  await expect(tv.getByRole('button', { name: 'Anna' })).toHaveCount(0)

  // Gesteuert wird von der Leinwand (hier: das "Handy" der Moderation)
  await page.goto(`/live/${live.id}/praesentieren`)
  await page.getByRole('button', { name: 'Starten' }).click()
  await expect(tv.getByRole('heading', { name: 'Wo feiern wir?' })).toBeVisible()
  await expect(tv.getByRole('img', { name: 'Bild zur Frage' })).toBeVisible()
  expect(await tv.getByRole('img', { name: 'Bild zur Frage' }).evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(1)
  await expect(tv.getByText('0 von 1 haben geantwortet')).toBeVisible()
  await anna.getByRole('button', { name: /^Dreieck Hütte/ }).click()
  await expect(tv.getByLabel('richtig')).toBeVisible()

  // Wortwolke: Begriffe lassen sich auf dem Bildschirm nicht ausblenden
  await page.getByRole('button', { name: 'Rangliste' }).click()
  await expect(tv.getByRole('heading', { name: 'Rangliste' })).toBeVisible()
  await page.getByRole('button', { name: 'Nächste Frage' }).click()
  await anna.getByLabel('Dein Begriff').fill('Gesundheit')
  await anna.getByRole('button', { name: /Abschicken|Senden/ }).click()
  await expect(tv.getByLabel('Wortwolke').getByText('Gesundheit')).toBeVisible()
  await expect(tv.getByLabel('Wortwolke').getByRole('button')).toHaveCount(0)
  await expect(page.getByLabel('Wortwolke').getByRole('button', { name: /Gesundheit/ })).toBeVisible()

  await page.getByRole('button', { name: 'Zum Ergebnis' }).click()
  await expect(tv.getByRole('heading', { name: 'Siegertreppchen' })).toBeVisible()
  await expect(tv.getByRole('link', { name: 'Verwaltungsseite' })).toHaveCount(0)
  await anna.context().close()
  await tv.context().close()
})

test('Bildschirm-Link: falscher Schlüssel, neu erzeugt, abgeschaltet - jeweils nichts zu sehen, auch keine Bilder', async ({ page, browser }) => {
  const owner = await createAccount()
  const live = await createLive(owner.id)
  const image = await prisma.liveImage.create({ data: { sessionId: live.id, type: 'image/png', data: PNG } })
  const tv = await guest(browser)

  // Ohne Link gibt es keinen Bildschirm, auch nicht mit leerem Schlüssel
  expect((await tv.goto(`/live/${live.id}/bildschirm`))!.status()).toBe(404)
  expect((await tv.goto(`/live/${live.id}/bildschirm?k=`))!.status()).toBe(404)
  expect((await tv.request.get(`/api/live/${live.id}?as=screen&k=`)).status()).toBe(404)

  await login(page, owner.email)
  const first = await screenLink(page, live.id)
  const key = new URL(first).searchParams.get('k')!
  expect((await tv.goto(first))!.status()).toBe(200)
  expect((await tv.request.get(`/api/live/${live.id}?as=screen&k=${key}`)).status()).toBe(200)
  expect((await tv.request.get(`/api/live/bild/${image.id}?k=${key}`)).status()).toBe(200)
  expect((await tv.request.get(`/api/live/bild/${image.id}`)).status()).toBe(404)
  expect((await tv.request.get(`/api/live/bild/${image.id}?k=${key.slice(0, -1)}x`)).status()).toBe(404)
  // Der Schlüssel taugt nicht als Leinwand: ?as=host prüft weiter das Konto
  expect((await tv.request.get(`/api/live/${live.id}?as=host&k=${key}`)).status()).toBe(404)
  // ... und nicht für eine andere Runde
  const other = await createLive(owner.id)
  expect((await tv.request.get(`/api/live/${other.id}?as=screen&k=${key}`)).status()).toBe(404)

  // Neuer Link: der alte gilt nicht mehr - auch ein schon offener Bildschirm zeigt sofort nichts mehr
  await expect(tv.getByLabel('PIN')).toBeVisible()
  await page.getByRole('button', { name: 'Neuen Link erzeugen' }).click()
  await expect(tv.getByText('Dieser Bildschirm-Link gilt nicht mehr.')).toBeVisible({ timeout: 5000 })
  await expect(tv.getByLabel('PIN')).toHaveCount(0)
  const field = page.getByRole('textbox', { name: 'Bildschirm-Link' })
  await expect(field).not.toHaveValue(first)
  const second = await field.inputValue()
  expect((await tv.goto(first))!.status()).toBe(404)
  expect((await tv.request.get(`/api/live/bild/${image.id}?k=${key}`)).status()).toBe(404)
  expect((await tv.goto(second))!.status()).toBe(200)

  // Abschalten
  await page.getByRole('button', { name: 'Abschalten' }).click()
  await expect(page.getByText('Bildschirm-Link abgeschaltet.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Bildschirm-Link' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Bildschirm ↗' })).toHaveCount(0)
  expect((await prisma.liveSession.findUniqueOrThrow({ where: { id: live.id } })).screenKey).toBeNull()
  expect((await tv.goto(second))!.status()).toBe(404)

  // Fremde dürfen den Link nicht erzeugen: die Action prüft das Konto
  const stranger = await createAccount()
  const strangerPage = await guest(browser)
  await login(strangerPage, stranger.email)
  expect((await strangerPage.goto(`/live/${live.id}/verwalten`))!.status()).toBe(404)
  await tv.context().close()
  await strangerPage.context().close()
})
