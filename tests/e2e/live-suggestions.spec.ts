import { expect, test, type Browser, type Page } from '@playwright/test'
import { createAccount, login, prisma, unique, uniqueIp } from './helpers'

// Live-Runden: Warteliste in Minigolf-Runden (README "Live-Runden", LiveSuggestion) - Teilnehmende schlagen Fragen vor,
// die Verwaltung übernimmt sie auf der Leinwand. Ungeprüftes darf nicht auf den Bildschirm, und niemand sieht, von wem es ist.

async function createGolf(ownerId: string, questions: string[], data: { suggestOpen?: boolean; screenKey?: string; golf?: boolean } = {}) {
  return prisma.liveSession.create({
    data: {
      title: `Warteliste ${unique()}`, ownerId, golf: true, suggestOpen: true, ...data,
      pin: String(100_000 + Math.floor(Math.random() * 900_000)),
      questions: { create: questions.map((text, position) => ({ position, text, kind: 'GUESS' as const, timeLimit: null })) }
    }
  })
}

async function joinAs(browser: Browser, pin: string, nickname: string): Promise<Page> {
  const context = await browser.newContext({ locale: 'de-DE', extraHTTPHeaders: { 'x-forwarded-for': uniqueIp() } })
  const page = await context.newPage()
  await page.goto(`/live?pin=${pin}`)
  await page.getByLabel('Spitzname').fill(nickname)
  await page.getByRole('button', { name: /Los geht/ }).click()
  await expect(page.getByText(`Du bist dabei, ${nickname}!`)).toBeVisible()
  return page
}

async function suggest(phone: Page, text: string) {
  await phone.getByLabel('Eigene Frage vorschlagen').fill(text)
  await phone.getByRole('button', { name: 'In die Warteliste' }).click()
  await expect(phone.getByRole('listitem').filter({ hasText: text })).toBeVisible()
}

async function guess(phone: Page, yes: boolean, value: number) {
  await phone.getByRole('button', { name: yes ? 'Ja' : 'Nein', exact: true }).click()
  await phone.getByLabel(/Wie viele von euch/).fill(String(value))
  await phone.getByRole('button', { name: 'Abschicken' }).click()
}

// Aus der Seite heraus: page.request schickt das Secure-Cookie der Sitzung über http nicht mit.
const load = (page: Page, path: string) => page.evaluate(async url => (await fetch(url)).text(), path)
const texts = async (sessionId: string) => (await prisma.liveQuestion.findMany({ where: { sessionId }, orderBy: { position: 'asc' } })).map(q => `${q.position} ${q.text}`)

test('Warteliste: vorschlagen, übernehmen als nächste oder ans Ende, ablehnen, spielen - ohne Namen und nicht auf dem Bildschirm', async ({ page, browser }) => {
  const owner = await createAccount()
  const screenKey = `k${unique()}`
  const live = await createGolf(owner.id, ['Frage eins?', 'Frage zwei?'], { screenKey })
  await login(page, owner.email)
  await page.goto(`/live/${live.id}/praesentieren`)
  await expect(page.getByText('Auf dem Handy vorschlagen.')).toBeVisible()
  const anna = await joinAs(browser, live.pin!, 'Anna')
  const ben = await joinAs(browser, live.pin!, 'Ben')
  const cleo = await joinAs(browser, live.pin!, 'Cleo')

  await suggest(anna, 'Wer war schon mal in Rom?')
  await suggest(anna, 'Wer kann jonglieren?')
  await suggest(ben, 'Etwas Unpassendes?')
  await expect(ben.getByText('Wer war schon mal in Rom?')).toHaveCount(0)

  // Eingeklappt: erst auf Klick sichtbar, ohne Namen
  const toggle = page.getByRole('button', { name: 'Warteliste (3)' })
  await expect(toggle).toBeVisible()
  await expect(page.getByText('Etwas Unpassendes?')).toHaveCount(0)
  await toggle.click()
  const queue = page.getByRole('region', { name: 'Warteliste' })
  await expect(queue.getByRole('listitem')).toHaveCount(3)
  await expect(queue).not.toContainText(/Anna|Ben/)
  const host = JSON.parse(await load(page, `/api/live/${live.id}?as=host`))
  expect(host.suggestions.map((s: object) => Object.keys(s).sort())).toEqual([['id', 'text'], ['id', 'text'], ['id', 'text']])

  // Der Bildschirm-Link bekommt die Vorschläge auch in den Daten nicht, andere Handys ebenso wenig
  const screen = await (await browser.newContext({ locale: 'de-DE' })).newPage()
  await screen.goto(`/live/${live.id}/bildschirm?k=${screenKey}`)
  await expect(screen.getByRole('list', { name: 'Teilnehmende' })).toContainText('Anna')
  expect(await screen.content()).not.toContain('Unpassendes')
  expect(await load(screen, `/api/live/${live.id}?as=screen&k=${screenKey}`)).not.toContain('Unpassendes')
  await expect(screen.getByRole('button', { name: /Warteliste/ })).toHaveCount(0)
  expect(await load(anna, `/api/live/${live.id}`)).not.toContain('Unpassendes')

  // Während der ersten Frage als nächste übernehmen: Die laufende bleibt, die geplante rückt nach hinten
  await page.getByRole('button', { name: 'Starten' }).click()
  await expect(anna.getByText('Frage eins?')).toBeVisible()
  await expect(anna.getByLabel('Eigene Frage vorschlagen')).toHaveCount(0)
  await queue.getByRole('listitem').filter({ hasText: 'Rom' }).getByRole('button', { name: 'Als nächste' }).click()
  await expect(queue.getByText('2 Fragen kommen noch')).toBeVisible()
  await queue.getByRole('listitem').filter({ hasText: 'jonglieren' }).getByRole('button', { name: 'Ans Ende' }).click()
  await expect(queue.getByText('3 Fragen kommen noch')).toBeVisible()
  await queue.getByRole('button', { name: 'Ablehnen' }).click()
  await expect(queue.getByText('Noch keine Vorschläge')).toBeVisible()
  expect(await texts(live.id)).toEqual(['0 Frage eins?', '1 Wer war schon mal in Rom?', '2 Frage zwei?', '3 Wer kann jonglieren?'])
  expect(await prisma.liveSuggestion.count({ where: { sessionId: live.id } })).toBe(0)

  await guess(anna, true, 1)
  // Nach der Antwort geht es wieder, der abgelehnte Vorschlag ist bei Ben weg
  await expect(anna.getByLabel('Eigene Frage vorschlagen')).toBeVisible()
  await guess(ben, false, 1)
  await guess(cleo, false, 1)
  await expect(page.getByText('1 von 3 sagen Ja')).toBeVisible()
  await expect(ben.getByText('Etwas Unpassendes?')).toHaveCount(0)

  // Die übernommene Frage wird gespielt und gewertet; ein Entwurf übersteht sie
  await ben.getByLabel('Eigene Frage vorschlagen').fill('Halb getippt')
  await page.getByRole('button', { name: 'Rangliste' }).click()
  await page.getByRole('button', { name: 'Nächste Frage' }).click()
  await expect(page.getByRole('heading', { name: 'Wer war schon mal in Rom?' })).toBeVisible()
  await expect(page.getByText('Frage 2 von 4')).toBeVisible()
  for (const phone of [anna, ben, cleo]) await guess(phone, true, 3)
  await expect(page.getByText('3 von 3 sagen Ja')).toBeVisible()
  await expect(ben.getByLabel('Eigene Frage vorschlagen')).toHaveValue('Halb getippt')

  // Übrige Vorschläge verschwinden mit dem Ende, die Leinwand sagt es vorher
  await suggest(cleo, 'Kommt nicht mehr dran?')
  await expect(page.getByRole('button', { name: 'Warteliste (1)' })).toBeVisible()
  const asked = page.waitForEvent('dialog').then(async dialog => { const text = dialog.message(); await dialog.accept(); return text })
  await page.getByRole('button', { name: 'Beenden' }).click()
  expect(await asked).toContain('steht noch 1 Vorschlag, der dabei gelöscht wird')
  await expect(page.getByLabel('Siegertreppchen')).toBeVisible()
  expect(await prisma.liveSuggestion.count({ where: { sessionId: live.id } })).toBe(0)
  await expect(cleo.getByLabel('Eigene Frage vorschlagen')).toHaveCount(0)
  for (const p of [anna, ben, cleo, screen]) await p.context().close()
})

test('Warteliste: höchstens 3 pro Person, zurückziehen, schließen und wieder öffnen', async ({ page, browser }) => {
  const owner = await createAccount()
  const live = await createGolf(owner.id, ['Frage eins?'])
  await login(page, owner.email)
  await page.goto(`/live/${live.id}/praesentieren`)
  const anna = await joinAs(browser, live.pin!, 'Anna')
  await expect(anna.getByRole('button', { name: 'In die Warteliste' })).toBeDisabled()
  for (const n of [1, 2, 3]) await suggest(anna, `Vorschlag ${n}?`)
  await expect(anna.getByText('Du hast 3 Vorschläge in der Warteliste.')).toBeVisible()
  await expect(anna.getByLabel('Eigene Frage vorschlagen')).toHaveCount(0)
  await anna.getByRole('button', { name: '"Vorschlag 2?" zurückziehen' }).click()
  await expect(anna.getByLabel('Eigene Frage vorschlagen')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Warteliste (2)' })).toBeVisible()

  await page.getByRole('button', { name: 'Warteliste (2)' }).click()
  await anna.getByLabel('Eigene Frage vorschlagen').fill('Zu spät?')
  await page.getByRole('button', { name: 'Vorschläge schließen' }).click()
  await expect(anna.getByLabel('Eigene Frage vorschlagen')).toHaveCount(0)
  await expect(anna.getByText('Vorschlag 1?')).toBeVisible()
  await expect(page.getByText('Auf dem Handy vorschlagen.')).toHaveCount(0)
  await page.getByRole('button', { name: 'Vorschläge zulassen' }).click()
  await expect(anna.getByLabel('Eigene Frage vorschlagen')).toHaveValue('Zu spät?')

  // Entfernen nimmt auch die Vorschläge mit
  await page.getByRole('button', { name: 'Anna' }).click()
  await page.getByRole('button', { name: 'Ja', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Warteliste (0)' })).toBeVisible()
  await anna.context().close()
})

test('Warteliste ohne eigene Fragen: Anlegen, erst übernehmen, dann starten; ohne Minigolf gibt es sie nicht', async ({ page, browser }) => {
  const owner = await createAccount()
  await login(page, owner.email)
  await page.goto('/live/neu')
  await page.getByLabel('Titel').fill('Nur Warteliste')
  const option = page.getByRole('checkbox', { name: /Warteliste/ })
  await expect(option).toHaveCount(0)
  await page.getByRole('checkbox', { name: /Minigolf/ }).check()
  await expect(page.getByRole('button', { name: 'Frage entfernen' })).toBeDisabled()
  await option.check()
  await page.getByRole('button', { name: 'Frage entfernen' }).click()
  await expect(page.getByText('Keine eigenen Fragen')).toBeVisible()
  // Ohne Warteliste steht wieder eine leere Frage da
  await option.uncheck()
  await expect(page.getByRole('textbox', { name: 'Frage 1', exact: true })).toBeVisible()
  await option.check()
  await page.getByRole('button', { name: 'Frage entfernen' }).click()
  await page.getByRole('button', { name: 'Live-Runde anlegen' }).click()
  await expect(page.getByText('Live-Runde angelegt.')).toBeVisible()
  await expect(page.getByText('Warteliste: 0 Vorschläge')).toBeVisible()

  const live = await prisma.liveSession.findFirstOrThrow({ where: { ownerId: owner.id }, include: { questions: true } })
  expect(live).toMatchObject({ golf: true, suggestOpen: true, questions: [] })
  await page.goto(`/live/${live.id}/bearbeiten`)
  await expect(option).toBeChecked()
  await expect(page.getByText('Keine eigenen Fragen')).toBeVisible()

  await page.goto(`/live/${live.id}/praesentieren`)
  const anna = await joinAs(browser, live.pin!, 'Anna')
  await expect(page.getByText('Übernimm zuerst eine Frage aus der Warteliste.')).toBeVisible()
  const start = page.getByRole('button', { name: 'Starten' })
  await expect(start).toBeDisabled()
  await suggest(anna, 'Wer war schon mal in Rom?')
  await page.getByRole('button', { name: 'Warteliste (1)' }).click()
  await page.getByRole('button', { name: 'Als nächste' }).click()
  await expect(start).toBeEnabled()
  expect(await prisma.liveQuestion.findMany({ where: { sessionId: live.id }, select: { position: true, kind: true, timeLimit: true } })).toEqual([{ position: 0, kind: 'GUESS', timeLimit: 30 }])
  await start.click()
  await expect(anna.getByText('Wer war schon mal in Rom?')).toBeVisible()
  await anna.context().close()

  // Quizrunde: kein Knopf, auch wenn das Feld in der Datenbank gesetzt wäre
  const quiz = await createGolf(owner.id, [], { golf: false })
  await page.goto(`/live/${quiz.id}/praesentieren`)
  await expect(page.getByRole('button', { name: 'Beitritt sperren' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Warteliste/ })).toHaveCount(0)
})
