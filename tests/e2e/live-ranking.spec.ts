import { expect, test, type Browser, type Page } from '@playwright/test'
import type { LiveQuestionKind } from '@prisma/client'
import { createAccount, login, prisma, unique, uniqueIp } from './helpers'
import { isCorrectResponse, isFullRanking, rankingOrder, rankingResult } from '../../app/lib/live'

// Live-Runden: Rangfolge (README "Live-Runden", Frageart RANKING) - alle Antworten der Reihe nach antippen,
// gemeinsame Rangfolge nach Borda, als Quiz genau die richtige Reihenfolge.

type Q = { text: string; kind?: LiveQuestionKind; answers: [string, boolean][] }

async function createLive(ownerId: string, questions: Q[]) {
  return prisma.liveSession.create({
    data: {
      title: `Runde ${unique()}`,
      ownerId,
      pin: String(100_000 + Math.floor(Math.random() * 900_000)),
      questions: {
        create: questions.map((q, position) => ({
          position, text: q.text, kind: q.kind ?? 'RANKING', timeLimit: null,
          answers: { create: q.answers.map(([label, isCorrect], i) => ({ position: i, label, isCorrect })) }
        }))
      }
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

async function startedRound(page: Page, browser: Browser, questions: Q[], names: string[]) {
  const owner = await createAccount()
  const live = await createLive(owner.id, questions)
  await login(page, owner.email)
  await page.goto(`/live/${live.id}/praesentieren`)
  const phones = []
  for (const name of names) phones.push(await joinAs(browser, live.pin!, name))
  await page.getByRole('button', { name: 'Starten' }).click()
  return { live, phones }
}

async function rank(phone: Page, labels: string[]) {
  for (const label of labels) await phone.getByRole('button', { name: label, exact: true }).click()
  await phone.getByRole('button', { name: 'Reihenfolge abschicken' }).click()
  await expect(phone.getByText('Antwort gespeichert')).toBeVisible()
}

test('Rangfolge als Umfrage: antippen, herausnehmen, abschicken; Leinwand zeigt die gemeinsame Rangfolge nach Borda', async ({ page, browser }) => {
  const food = ['Pizza', 'Sushi', 'Döner', 'Salat']
  const { live, phones: [anna, ben, cleo] } = await startedRound(page, browser, [
    { text: 'Was essen wir an Silvester?', answers: food.map(f => [f, false]) }
  ], ['Anna', 'Ben', 'Cleo'])
  await expect(page.getByText('in die eigene Reihenfolge bringen')).toBeVisible()

  // Abschicken erst, wenn alle einen Platz haben; nochmal antippen nimmt heraus, die übrigen rücken auf
  const submit = anna.getByRole('button', { name: /abschicken|antippen$/ })
  await expect(submit).toHaveText('Noch 4 antippen')
  await expect(submit).toBeDisabled()
  await anna.getByRole('button', { name: 'Sushi', exact: true }).click()
  await anna.getByRole('button', { name: 'Pizza', exact: true }).click()
  await expect(anna.getByRole('button', { name: 'Pizza, Platz 2' })).toBeVisible()
  await anna.getByRole('button', { name: 'Sushi, Platz 1' }).click()
  await expect(anna.getByRole('button', { name: 'Pizza, Platz 1' })).toBeVisible()
  await anna.getByRole('button', { name: 'Zurücksetzen' }).click()
  await expect(submit).toHaveText('Noch 4 antippen')

  await rank(anna, ['Pizza', 'Sushi', 'Döner', 'Salat'])
  await expect(anna.getByText('1. Pizza, 2. Sushi, 3. Döner, 4. Salat')).toBeVisible()
  await expect(page.getByText('1 von 3 haben geantwortet')).toBeVisible()
  await rank(ben, ['Sushi', 'Pizza', 'Salat', 'Döner'])
  await rank(cleo, ['Pizza', 'Döner', 'Sushi', 'Salat'])

  // Platz p von 4 bringt 4 - p Punkte: Pizza 3+2+3, Sushi 2+3+1, Döner 1+0+2, Salat 0+1+0
  const rows = page.getByLabel('Gemeinsame Rangfolge').getByRole('listitem')
  await expect(rows).toHaveText([
    /^1\.\s*Pizza\s*Ø Platz 1,3 · 8 Punkte · 2× vorn$/,
    /^2\.\s*Sushi\s*Ø Platz 2 · 6 Punkte · 1× vorn$/,
    /^3\.\s*Döner\s*Ø Platz 3 · 3 Punkte$/,
    /^4\.\s*Salat\s*Ø Platz 3,7 · 1 Punkt$/
  ])
  await expect(ben.getByText('Danke für deine Reihenfolge!')).toBeVisible()
  await expect(ben.getByLabel('Gemeinsame Rangfolge').getByRole('listitem').first()).toHaveText(/Pizza\s*Ø Platz 1,3/)
  // Umfrage: keine Punkte, keine Rangliste danach
  await expect(page.getByRole('button', { name: 'Zum Ergebnis' })).toBeVisible()
  expect((await prisma.liveResponse.findMany({ where: { question: { sessionId: live.id } } })).map(r => r.points)).toEqual([0, 0, 0])

  // Verwaltung und CSV
  await page.goto(`/live/${live.id}/verwalten`)
  await expect(page.getByText('Rangfolge · ohne Zeitlimit · 3 Antworten')).toBeVisible()
  await expect(page.getByLabel('Gemeinsame Rangfolge').getByRole('listitem').first()).toHaveText(/Pizza\s*Ø Platz 1,3 · 8 Punkte/)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('link', { name: /CSV-Export/ }).click()
  const csv = (await (await (await downloadPromise).createReadStream()).toArray()).map(c => c.toString('utf8')).join('')
  expect(csv).toContain('1. Pizza (Ø Platz 1,3)')
  expect(csv).toContain('8 Borda-Punkte')
  expect(csv).toContain('1. Sushi, 2. Pizza, 3. Salat, 4. Döner')
})

test('Rangfolge als Quiz: Handys zeigen gemischt, Punkte nur für genau die richtige Reihenfolge, danach Rangliste', async ({ page, browser }) => {
  const films = ['Star Wars', 'Titanic', 'Avatar']
  const { live, phones: [anna, ben] } = await startedRound(page, browser, [
    { text: 'Sortiere nach Erscheinungsjahr, das älteste zuerst', answers: films.map(f => [f, true]) }
  ], ['Anna', 'Ben'])
  await expect(page.getByText('in die richtige Reihenfolge bringen')).toBeVisible()
  await expect(anna.getByText('Tippe die Antworten in der richtigen Reihenfolge an.')).toBeVisible()
  const shown = await anna.getByLabel('Antworten').getByRole('button').allTextContents()
  expect(shown.map(t => t.trim())).not.toEqual(films)
  expect(await ben.getByLabel('Antworten').getByRole('button').allTextContents()).toEqual(shown)
  // Die Leinwand zeigt dieselbe Reihenfolge
  expect((await page.getByRole('listitem').allTextContents()).map(t => t.trim())).toEqual(shown.map(t => t.trim()))

  await rank(anna, films)
  await rank(ben, ['Titanic', 'Star Wars', 'Avatar'])

  await expect(anna.getByText('Richtig!')).toBeVisible()
  await expect(ben.getByText('Leider falsch')).toBeVisible()
  await expect(ben.getByText('Richtig war: 1. Star Wars, 2. Titanic, 3. Avatar')).toBeVisible()
  await expect(page.getByText('1 von 2 genau richtig')).toBeVisible()
  await expect(page.getByText('Richtig: 1. Star Wars · 2. Titanic · 3. Avatar')).toBeVisible()
  const points = Object.fromEntries((await prisma.liveResponse.findMany({ where: { question: { sessionId: live.id } }, include: { player: true } })).map(r => [r.player.nickname, r.points]))
  expect(points).toEqual({ Anna: 1000, Ben: 0 })
  await page.getByRole('button', { name: 'Rangliste' }).click()
  await expect(page.getByLabel('Rangliste').getByRole('listitem').first()).toHaveText(/Anna\s*1000/)
})

test('Rangfolge anlegen: Antworten verschieben, Quiz-Häkchen macht die Reihenfolge zur Lösung', async ({ page }) => {
  const owner = await createAccount()
  await login(page, owner.email)
  await page.goto('/live/neu')
  await page.getByLabel('Titel').fill('Silvester-Quiz')
  await page.getByLabel('Frage 1', { exact: true }).fill('Sortiere nach Einwohnerzahl, die größte zuerst')
  await page.getByLabel('Art', { exact: true }).selectOption('RANKING')
  await expect(page.getByText('Umfrage: Jede*r bringt alle Antworten in die eigene Reihenfolge')).toBeVisible()
  for (const [j, city] of ['Köln', 'Berlin', 'Koblenz'].entries()) await page.getByLabel(`Frage 1, Antwort ${j + 1}`).fill(city)
  await page.getByRole('button', { name: 'Antwort 2 nach oben' }).click()
  await expect(page.getByLabel('Frage 1, Antwort 1')).toHaveValue('Berlin')
  await page.getByLabel('Diese Reihenfolge ist die richtige (Quiz)').check()
  await expect(page.getByText('die Handys zeigen sie gemischt')).toBeVisible()
  await page.getByRole('button', { name: '+ Weitere Frage' }).click()
  await page.getByLabel('Frage 2', { exact: true }).fill('Lieblingsspiel?')
  await page.getByLabel('Art', { exact: true }).nth(1).selectOption('RANKING')
  for (const [j, game] of ['Wizard', 'Werwolf'].entries()) await page.getByLabel(`Frage 2, Antwort ${j + 1}`).fill(game)
  await page.getByRole('button', { name: 'Live-Runde anlegen' }).click()
  await page.waitForURL(/verwalten\?angelegt=1/)

  const id = new URL(page.url()).pathname.split('/')[2]
  const questions = await prisma.liveQuestion.findMany({ where: { sessionId: id }, orderBy: { position: 'asc' }, include: { answers: { orderBy: { position: 'asc' } } } })
  expect(questions.map(q => q.kind)).toEqual(['RANKING', 'RANKING'])
  expect(questions[0].answers.map(a => [a.label, a.isCorrect])).toEqual([['Berlin', true], ['Köln', true], ['Koblenz', true]])
  expect(questions[1].answers.map(a => [a.label, a.isCorrect])).toEqual([['Wizard', false], ['Werwolf', false]])
  await expect(page.getByText('Rangfolge · 20 s · Quiz')).toBeVisible()
  await expect(page.getByText('Quiz: Diese Reihenfolge ist die Lösung')).toBeVisible()

  // Beim Bearbeiten bleibt das Häkchen
  await page.goto(`/live/${id}/bearbeiten`)
  await expect(page.getByLabel('Diese Reihenfolge ist die richtige (Quiz)').first()).toBeChecked()
  await expect(page.getByLabel('Diese Reihenfolge ist die richtige (Quiz)').nth(1)).not.toBeChecked()
})

test('Rangfolge: nur vollständige Reihenfolgen zählen, gemischte Reihenfolge fest und nie die Lösung', () => {
  const answers = ['a', 'b', 'c'].map((id, position) => ({ id, label: id.toUpperCase(), isCorrect: true, position }))
  expect(isFullRanking(['a', 'b', 'c'], answers)).toBe(true)
  expect(isFullRanking(['a', 'b'], answers)).toBe(false)
  expect(isFullRanking(['a', 'a', 'b'], answers)).toBe(false)
  expect(isFullRanking(['a', 'b', 'x'], answers)).toBe(false)

  // Unvollständige (manipulierte) Antworten fallen aus der Wertung
  const rows = rankingResult(answers, [{ answerId: null, choices: '["c","b","a"]' }, { answerId: null, choices: '["a","b"]' }, { answerId: null, choices: 'kaputt' }])
  expect(rows.map(r => [r.id, r.points, r.averageRank, r.first])).toEqual([['c', 2, 1, 1], ['b', 1, 2, 0], ['a', 0, 3, 0]])

  const q = { id: 'frage-1', kind: 'RANKING' as const, target: null, tolerance: null, answers }
  expect(isCorrectResponse(q, { answerId: null, choices: '["a","b","c"]', numberValue: null, text: null, judgedCorrect: null })).toBe(true)
  expect(isCorrectResponse(q, { answerId: null, choices: '["b","a","c"]', numberValue: null, text: null, judgedCorrect: null })).toBe(false)
  // Umfrage: nie richtig, Reihenfolge wie angelegt
  const survey = { ...q, answers: answers.map(a => ({ ...a, isCorrect: false })) }
  expect(isCorrectResponse(survey, { answerId: null, choices: '["a","b","c"]', numberValue: null, text: null, judgedCorrect: null })).toBe(false)
  expect(rankingOrder(survey).map(a => a.id)).toEqual(['a', 'b', 'c'])

  for (let i = 0; i < 50; i++) {
    const question = { ...q, id: `frage-${i}` }
    const order = rankingOrder(question).map(a => a.id)
    expect(order).not.toEqual(['a', 'b', 'c'])
    expect([...order].sort()).toEqual(['a', 'b', 'c'])
    expect(rankingOrder(question).map(a => a.id)).toEqual(order)
  }
})
