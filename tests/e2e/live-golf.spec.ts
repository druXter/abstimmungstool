import { expect, test, type Browser, type Page } from '@playwright/test'
import { createAccount, login, prisma, unique, uniqueIp } from './helpers'

// Live-Runden: Minigolf (README "Live-Runden", Frageart GUESS) - anonym Ja oder Nein, dazu schätzen, wie viele Ja sagen;
// die wenigsten Punkte gewinnen. Wer Ja gesagt hat, darf nirgends stehen.

async function createGolf(ownerId: string, questions: string[]) {
  return prisma.liveSession.create({
    data: {
      title: `Minigolf ${unique()}`, ownerId, golf: true,
      pin: String(100_000 + Math.floor(Math.random() * 900_000)),
      questions: { create: questions.map((text, position) => ({ position, text, kind: 'GUESS' as const, timeLimit: null })) }
    }
  })
}

async function joinAs(browser: Browser, pin: string, nickname: string, dabei = `Du bist dabei, ${nickname}!`): Promise<Page> {
  const context = await browser.newContext({ locale: 'de-DE', extraHTTPHeaders: { 'x-forwarded-for': uniqueIp() } })
  const page = await context.newPage()
  await page.goto(`/live?pin=${pin}`)
  await page.getByLabel('Spitzname').fill(nickname)
  await page.getByRole('button', { name: /Los geht/ }).click()
  await expect(page.getByText(dabei)).toBeVisible()
  return page
}

async function guess(phone: Page, yes: boolean, value: number) {
  await phone.getByRole('button', { name: yes ? 'Ja' : 'Nein', exact: true }).click()
  await phone.getByLabel(/Wie viele von euch/).fill(String(value))
  await phone.getByRole('button', { name: 'Abschicken' }).click()
}

// Aus der Seite heraus: page.request schickt das Secure-Cookie der Sitzung über http nicht mit.
const load = (page: Page, path: string) => page.evaluate(async url => (await fetch(url)).text(), path)

test('Minigolf: Abstand zählt, wenigste Punkte gewinnen, später Dazugekommene zahlen drauf, Ja bleibt anonym', async ({ page, browser }) => {
  const owner = await createAccount()
  const live = await createGolf(owner.id, ['Wer ist schon mal schwarzgefahren?', 'Wer mag Ananas auf Pizza?'])
  await login(page, owner.email)
  await page.goto(`/live/${live.id}/praesentieren`)
  await expect(page.getByText('Ab 3 Teilnehmenden.')).toBeVisible()
  const anna = await joinAs(browser, live.pin!, 'Anna')
  const ben = await joinAs(browser, live.pin!, 'Ben')
  const cleo = await joinAs(browser, live.pin!, 'Cleo')
  await expect(page.getByText('Ab 3 Teilnehmenden.')).toHaveCount(0)
  await page.getByRole('button', { name: 'Starten' }).click()
  await expect(page.getByText('Ja oder Nein? Und wie viele von euch sagen Ja?')).toBeVisible()

  // Erst mit Ja oder Nein UND einer möglichen Zahl
  const submit = anna.getByRole('button', { name: 'Abschicken' })
  await anna.getByLabel('Wie viele von euch 3 sagen Ja?').fill('2')
  await expect(submit).toBeDisabled()
  await anna.getByRole('button', { name: 'Ja', exact: true }).click()
  await expect(submit).toBeEnabled()
  for (const wrong of ['4', '1,5', '-1', 'x']) {
    await anna.getByLabel(/Wie viele von euch/).fill(wrong)
    await expect(anna.getByText('Bitte eine ganze Zahl von 0 bis 3.')).toBeVisible()
    await expect(submit).toBeDisabled()
  }

  // Zwei Ja. Bis zur Auflösung verrät keine Ansicht die Zahl der Ja-Stimmen, auch der Verwaltung nicht.
  await guess(anna, true, 2)
  await expect(anna.getByText('Antwort gespeichert')).toBeVisible()
  await expect(anna.getByText('Schätzung: 2')).toBeVisible()
  await expect(page.getByText('1 von 3 haben geantwortet')).toBeVisible()
  await guess(ben, true, 3)
  await expect(page.getByText('2 von 3 haben geantwortet')).toBeVisible()
  expect((await prisma.liveQuestion.findFirstOrThrow({ where: { sessionId: live.id, position: 0 } })).yesCount).toBe(2)
  for (const [who, path] of [[page, `/api/live/${live.id}?as=host`], [anna, `/api/live/${live.id}`]] as const) {
    const view = JSON.parse(await load(who, path))
    expect(view.phase).toBe('QUESTION')
    expect(view.question.guess).toBeUndefined()
    expect(JSON.stringify(view)).not.toMatch(/yes/i)
  }
  const manage = await page.context().newPage()
  await manage.goto(`/live/${live.id}/verwalten`)
  await expect(manage.getByText('Das Ergebnis steht erst nach der Auflösung hier')).toBeVisible()
  await expect(manage.getByText(/sagen Ja/)).toHaveCount(0)
  expect(await load(manage, `/live/${live.id}/verwalten/export`)).toContain('kein Ergebnis')

  await guess(cleo, false, 0)
  await expect(page.getByText('2 von 3 sagen Ja')).toBeVisible()
  await expect(page.getByText('1× genau getroffen')).toBeVisible()
  await expect(anna.getByText('Genau getroffen!')).toBeVisible()
  await expect(ben.getByText('Schätzung: 3, also 1 daneben: +1 Punkt')).toBeVisible()
  await expect(cleo.getByText('Schätzung: 0, also 2 daneben: +2 Punkte')).toBeVisible()

  // An der Antwort hängt nur die Schätzung: Ja (Anna) und Nein (Cleo) unterscheiden sich sonst in nichts.
  const stored = await prisma.liveResponse.findMany({ where: { question: { sessionId: live.id } }, include: { player: true } })
  expect(stored).toHaveLength(3)
  for (const r of stored) expect(r).toMatchObject({ answerId: null, choices: null, text: null, textKey: null, hidden: false, judgedCorrect: null, points: 0 })

  // Später dazu: schlechteste Abweichung + 1 = 3 Punkte
  const dora = await joinAs(browser, live.pin!, 'Dora', '2 von 3 sagen Ja')
  await expect(dora.getByText('Keine Antwort: +3 Punkte')).toBeVisible()
  await page.getByRole('button', { name: 'Rangliste' }).click()
  await expect(page.getByText('Die wenigsten Punkte gewinnen.')).toBeVisible()
  await expect(page.getByLabel('Rangliste').getByRole('listitem')).toHaveText([/1\.\s*Anna\s*0/, /2\.\s*Ben\s*1/, /3\.\s*Cleo\s*2/, /4\.\s*Dora\s*3/])
  await expect(anna.getByText('Platz 1 von 4')).toBeVisible()

  // Zweite Frage: niemand sagt Ja, Anna liegt weit daneben und fällt zurück
  await page.getByRole('button', { name: 'Nächste Frage' }).click()
  await guess(anna, false, 4)
  await guess(ben, false, 0)
  await guess(cleo, false, 1)
  await guess(dora, false, 0)
  await expect(page.getByText('0 von 4 sagen Ja')).toBeVisible()
  await page.getByRole('button', { name: 'Rangliste' }).click()
  await page.getByRole('button', { name: 'Zum Ergebnis' }).click()
  await expect(page.getByLabel('Siegertreppchen').getByText('1 Punkt', { exact: true })).toBeVisible()
  await expect(ben.getByText('Platz 1', { exact: true })).toBeVisible()
  await expect(anna.getByText('Platz 4', { exact: true })).toBeVisible()

  // Verwaltung und CSV: Summen und Schätzungen, aber kein Ja oder Nein je Person
  await page.goto(`/live/${live.id}/verwalten`)
  await expect(page.getByText('Minigolf: wenigste Punkte gewinnen')).toBeVisible()
  await expect(page.getByText('2 von 3 sagen Ja')).toBeVisible()
  await expect(page.getByText('1. Ben')).toBeVisible()
  const csv = (await load(page, `/live/${live.id}/verwalten/export`)).replaceAll('"', '')
  expect(csv).toMatch(/schwarzgefahren\?;Ja\/Nein mit Schätzung;Ja;2;/)
  expect(csv).toMatch(/schwarzgefahren\?;Ja\/Nein mit Schätzung;Nein;1;/)
  const annaRows = csv.split('\n').filter(line => line.startsWith('Anna;'))
  expect(annaRows).toHaveLength(2)
  expect(annaRows[0]).toMatch(/^Anna;1;Wer ist schon mal schwarzgefahren\?;Schätzung: 2;;0;/)

  // Neu starten setzt auch die Ja-Stimmen zurück
  page.on('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: /Neu starten/ }).click()
  await expect(page.getByText('Zurück in der Lobby')).toBeVisible()
  expect((await prisma.liveQuestion.findMany({ where: { sessionId: live.id } })).map(q => q.yesCount)).toEqual([0, 0])
  for (const phone of [anna, ben, cleo, dora]) await phone.context().close()
})

test('Minigolf mit zwei Personen: kein Ergebnis und keine Punkte, damit alle anonym bleiben', async ({ page, browser }) => {
  const owner = await createAccount()
  const live = await createGolf(owner.id, ['Wer hat schon mal geschummelt?'])
  await login(page, owner.email)
  await page.goto(`/live/${live.id}/praesentieren`)
  const anna = await joinAs(browser, live.pin!, 'Anna')
  const ben = await joinAs(browser, live.pin!, 'Ben')
  await page.getByRole('button', { name: 'Starten' }).click()
  await guess(anna, true, 2)
  await guess(ben, true, 0)
  await expect(page.getByText('gibt es erst ab 3 ein Ergebnis')).toBeVisible()
  await expect(anna.getByText('Zu wenige Antworten')).toBeVisible()
  const view = JSON.parse(await load(page, `/api/live/${live.id}?as=host`))
  expect(view.question.guess).toEqual({ yes: null, exact: 0, stats: null, values: [] })
  await page.getByRole('button', { name: 'Rangliste' }).click()
  await expect(page.getByLabel('Rangliste').getByRole('listitem')).toHaveText([/1\.\s*Anna\s*0/, /1\.\s*Ben\s*0/])
  await page.goto(`/live/${live.id}/verwalten`)
  await expect(page.getByText('Zu wenige Antworten (mindestens 3)')).toBeVisible()
  expect(await load(page, `/live/${live.id}/verwalten/export`)).toContain('kein Ergebnis')
  await anna.context().close()
  await ben.context().close()
})

test('Minigolf anlegen: eigene Frageart, andere Fragen ohne Lösung, kein Team-Modus, Fehlklick verliert nichts, Duplizieren', async ({ page }) => {
  const owner = await createAccount()
  await login(page, owner.email)
  await page.goto('/live/neu')
  await page.getByLabel('Titel').fill('Wer hat schon mal')
  const golf = page.getByRole('checkbox', { name: /Minigolf/ })
  const team = page.getByRole('checkbox', { name: /Team-Modus/ })
  const kind = page.getByLabel('Art', { exact: true })
  await expect(kind.getByRole('option', { name: 'Ja/Nein mit Schätzung' })).toHaveCount(0)
  await team.check()
  await golf.check()
  await expect(team).toBeDisabled()
  await expect(team).not.toBeChecked()
  await expect(page.getByText('Fragen aus Text übernehmen')).toHaveCount(0)
  await expect(kind).toHaveValue('GUESS')
  await page.getByRole('textbox', { name: 'Frage 1', exact: true }).fill('Wer war schon mal in Rom?')

  // Aus und wieder an: Die Frage bleibt, zwischendurch als Ja/Nein-Umfrage
  await golf.uncheck()
  await expect(kind).toHaveValue('CHOICE')
  await expect(page.getByRole('textbox', { name: 'Frage 1, Antwort 1' })).toHaveValue('Ja')
  await golf.check()
  await expect(kind).toHaveValue('GUESS')
  await expect(page.getByRole('textbox', { name: 'Frage 1', exact: true })).toHaveValue('Wer war schon mal in Rom?')

  await page.getByRole('button', { name: '+ Weitere Frage' }).click()
  await page.getByRole('textbox', { name: 'Frage 2', exact: true }).fill('Pizza oder Pasta?')
  await kind.nth(1).selectOption('CHOICE')
  await expect(page.getByText('In einer Minigolf-Runde eine Umfrage ohne Punkte')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'richtig' })).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Frage 2, Antwort 1' }).fill('Pizza')
  await page.getByRole('textbox', { name: 'Frage 2, Antwort 2' }).fill('Pasta')
  await page.getByRole('button', { name: 'Live-Runde anlegen' }).click()
  await expect(page.getByText('Live-Runde angelegt.')).toBeVisible()

  const live = await prisma.liveSession.findFirstOrThrow({ where: { ownerId: owner.id }, include: { questions: { orderBy: { position: 'asc' }, include: { answers: true } } } })
  expect(live).toMatchObject({ golf: true, teamMode: false })
  expect(live.questions.map(q => [q.kind, q.timeLimit, q.answers.length])).toEqual([['GUESS', 30, 0], ['CHOICE', 30, 2]])
  expect(live.questions[1].answers.some(a => a.isCorrect)).toBe(false)

  await page.getByRole('button', { name: 'Duplizieren' }).click()
  await expect(page.getByText('Kopie angelegt')).toBeVisible()
  await expect(golf).toBeChecked()
  await expect(kind.first()).toHaveValue('GUESS')
})
