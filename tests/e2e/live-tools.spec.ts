import { readFileSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { AI_QUIZ_FILE } from './ai-server'
import { createAccount, login, prisma, unique, uniqueIp } from './helpers'

// Live-Runden für spontane Fragerunden (README "Live-Runden"): duplizieren, Fragen aus Text und von der KI, Ton auf der
// Leinwand, Team-Modus.

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')

async function createLive(ownerId: string, { teamMode = false, timeLimit = null }: { teamMode?: boolean; timeLimit?: number | null } = {}) {
  return prisma.liveSession.create({
    data: {
      title: `Kneipenquiz ${unique()}`, ownerId, teamMode,
      pin: String(100_000 + Math.floor(Math.random() * 900_000)),
      questions: {
        create: [
          { position: 0, text: 'Hauptstadt von Frankreich?', kind: 'CHOICE', timeLimit, answers: { create: [{ position: 0, label: 'Paris', isCorrect: true }, { position: 1, label: 'Lyon', isCorrect: false }] } },
          { position: 1, text: 'Wie hoch ist der Everest?', kind: 'ESTIMATE', timeLimit: 30, target: 8848, tolerance: 500, unit: 'm' }
        ]
      }
    }
  })
}

async function guest(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: 'de-DE', extraHTTPHeaders: { 'x-forwarded-for': uniqueIp() } })
  return context.newPage()
}

// Aus der Seite heraus: page.request schickt das Secure-Cookie der Sitzung über http nicht mit.
const load = (page: Page, path: string) => page.evaluate(async url => { const r = await fetch(url); return { status: r.status, text: await r.text() } }, path)

const labels = (page: Page, question: number) => page.getByRole('textbox', { name: new RegExp(`^Frage ${question}, Antwort`) }).evaluateAll(inputs => inputs.map(i => (i as HTMLInputElement).value))

test('Duplizieren: Fragen, Bilder und Team-Modus in eine eigene Runde, ohne Teilnehmende und Freigaben', async ({ page, browser }) => {
  const owner = await createAccount()
  const helper = await createAccount()
  const live = await createLive(owner.id, { teamMode: true })
  const image = await prisma.liveImage.create({ data: { sessionId: live.id, type: 'image/png', data: PNG } })
  await prisma.liveQuestion.updateMany({ where: { sessionId: live.id, position: 0 }, data: { imageId: image.id, imageReveal: true } })
  await prisma.livePlayer.create({ data: { sessionId: live.id, nickname: 'Alt', nicknameKey: 'alt', tokenHash: unique() } })
  await prisma.liveAccess.create({ data: { sessionId: live.id, userId: helper.id } })
  await prisma.liveSession.update({ where: { id: live.id }, data: { phase: 'FINISHED', pin: null, screenKey: unique() } })

  // Auch ein Konto mit Freigabe darf duplizieren - die Kopie gehört dann ihm.
  await login(page, helper.email)
  await page.goto(`/live/${live.id}/verwalten`)
  await page.getByRole('button', { name: 'Duplizieren' }).click()
  await expect(page.getByText('Kopie angelegt')).toBeVisible()
  await expect(page.getByLabel('Titel')).toHaveValue(`${live.title} (Kopie)`)
  await expect(page.getByRole('checkbox', { name: /Team-Modus/ })).toBeChecked()

  const copy = await prisma.liveSession.findFirstOrThrow({
    where: { ownerId: helper.id },
    include: { players: true, access: true, images: true, questions: { orderBy: { position: 'asc' }, include: { answers: { orderBy: { position: 'asc' } } } } }
  })
  expect(copy).toMatchObject({ phase: 'LOBBY', currentIndex: -1, screenKey: null, players: [], access: [] })
  expect(copy.pin).toMatch(/^\d{6}$/)
  expect(copy.questions.map(q => [q.text, q.kind, q.timeLimit, q.target, q.unit, q.imageReveal, q.answers.map(a => [a.label, a.isCorrect])])).toEqual([
    ['Hauptstadt von Frankreich?', 'CHOICE', null, null, null, true, [['Paris', true], ['Lyon', false]]],
    ['Wie hoch ist der Everest?', 'ESTIMATE', 30, 8848, 'm', false, []]
  ])
  // Eigene Kopie des Bildes: Sie übersteht das Löschen des Originals.
  expect(copy.images).toHaveLength(1)
  expect(copy.images[0].id).not.toBe(image.id)
  expect(copy.questions[0].imageId).toBe(copy.images[0].id)
  await prisma.liveSession.delete({ where: { id: live.id } })
  expect((await load(page, `/api/live/bild/${copy.images[0].id}`)).status).toBe(200)

  // Abwandeln und speichern
  await page.getByRole('textbox', { name: 'Frage 1', exact: true }).fill('Hauptstadt von Italien?')
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Änderungen gespeichert.')).toBeVisible()
  await expect(page.getByText('1. Hauptstadt von Italien?')).toBeVisible()

  // Fremde kommen nicht an die Runde
  const stranger = await createAccount()
  const other = await guest(browser)
  await login(other, stranger.email)
  expect((await other.goto(`/live/${copy.id}/verwalten`))!.status()).toBe(404)
  await other.context().close()
})

test('Fragen aus Text: landen im Formular, leere erste Frage weicht, gespeichert wird mit der Runde', async ({ page }) => {
  const owner = await createAccount()
  await login(page, owner.email)
  await page.goto('/live/neu')
  await page.getByLabel('Titel').fill('Aus der Notiz')
  await page.getByText('Fragen aus Text übernehmen').click()
  const field = page.getByLabel('Fragen und Antworten')
  await expect(page.getByRole('button', { name: 'Übernehmen' })).toBeDisabled()
  await field.fill('Das ist kein Quiz')
  await page.getByRole('button', { name: 'Übernehmen' }).click()
  await expect(page.getByText('Darin wurden keine Fragen')).toBeVisible()

  await field.fill('Größter Planet? / Jupiter / Mars / Venus\nAutor von Faust? / Goethe\n\nWelche sind Primzahlen?\nA) 2\nB) 4\nC) 7\nAntwort: A, C')
  await page.getByRole('button', { name: 'Übernehmen' }).click()
  await expect(page.getByText('3 Fragen übernommen.')).toBeVisible()
  await expect(field).toHaveValue('')
  await expect(page.getByRole('textbox', { name: 'Frage 1', exact: true })).toHaveValue('Größter Planet?')
  await expect(page.getByRole('textbox', { name: 'Frage 4', exact: true })).toHaveCount(0)
  expect((await labels(page, 1)).sort()).toEqual(['Jupiter', 'Mars', 'Venus'])

  // Danach von Hand weiter: neue Frage hinten dran, ohne Schlüssel-Konflikt
  await page.getByRole('button', { name: '+ Weitere Frage' }).click()
  await page.getByRole('textbox', { name: 'Frage 4', exact: true }).fill('Pizza?')
  await page.getByRole('textbox', { name: 'Frage 4, Antwort 1' }).fill('Ja')
  await page.getByRole('textbox', { name: 'Frage 4, Antwort 2' }).fill('Nein')
  await page.getByRole('button', { name: 'Live-Runde anlegen' }).click()
  await expect(page.getByText('Live-Runde angelegt.')).toBeVisible()

  const questions = await prisma.liveQuestion.findMany({ where: { session: { ownerId: owner.id } }, orderBy: { position: 'asc' }, include: { answers: { orderBy: { position: 'asc' } } } })
  expect(questions.map(q => [q.text, q.kind, q.answers.filter(a => a.isCorrect).map(a => a.label)])).toEqual([
    ['Größter Planet?', 'CHOICE', ['Jupiter']],
    ['Autor von Faust?', 'TEXT', ['Goethe']],
    ['Welche sind Primzahlen?', 'MULTI', ['2', '7']],
    ['Pizza?', 'CHOICE', []]
  ])
})

test('KI-Fragen: nur Thema, Anzahl und Schwierigkeit gehen raus, Vorschläge stehen zum Prüfen im Formular', async ({ page }) => {
  const owner = await createAccount()
  await login(page, owner.email)
  await page.goto('/live/neu')
  await page.getByLabel('Titel').fill('Geheimer Titel')
  await page.getByRole('textbox', { name: 'Frage 1', exact: true }).fill('Meine eigene Frage')
  await page.getByText('Fragen von der KI vorschlagen lassen').click()
  await page.getByLabel('Thema').fill('Weltraum')
  await page.getByLabel('Anzahl').selectOption('3')
  await page.getByLabel('Schwierigkeit').selectOption('leicht')
  // Enter im Thema schlägt vor und schickt nicht das Formular ab
  await page.getByLabel('Thema').press('Enter')
  await expect(page.getByText('3 Fragen übernommen.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Frage 1', exact: true })).toHaveValue('Meine eigene Frage')
  await expect(page.getByRole('textbox', { name: 'Frage 4', exact: true })).toHaveValue('Weltraum 3?')
  expect((await labels(page, 2)).sort()).toEqual(['Falsch A', 'Falsch B', 'Falsch C', 'Richtig 1'])
  expect(await prisma.liveSession.count({ where: { ownerId: owner.id } })).toBe(0)

  const request = JSON.parse(readFileSync(AI_QUIZ_FILE, 'utf8')) as { store: boolean; text: string }
  expect(request.store).toBe(false)
  expect(request.text).toBe('Thema: Weltraum\nAnzahl: 3\nSchwierigkeit: leicht')

  await page.getByLabel('Thema').fill('Kaputt')
  await page.getByRole('button', { name: 'Vorschlagen' }).click()
  await expect(page.getByText('Das hat nicht geklappt.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Frage 5', exact: true })).toHaveCount(0)
})

test('Ton: aus, bis er eingeschaltet wird; Musik in der Lobby, Ticken am Ende, gemerkt nach dem Neuladen', async ({ page, browser }) => {
  // Mitzählen, was erzeugt wird - zu hören ist im Test nichts. Tick = Rechteck, Musik und Klänge = Dreieck und Sinus.
  await page.addInitScript(() => {
    const counts = ((window as unknown as { tones: Record<string, number> }).tones = {})
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      ;(counts as Record<string, number>)[this.type] = ((counts as Record<string, number>)[this.type] ?? 0) + 1
      return start.apply(this, args)
    }
  })
  const tones = (type: string) => page.evaluate(t => (window as unknown as { tones: Record<string, number> }).tones[t] ?? 0, type)

  const owner = await createAccount()
  const live = await createLive(owner.id, { timeLimit: 5 })
  await login(page, owner.email)
  await page.goto(`/live/${live.id}/praesentieren`)
  await expect(page.getByRole('button', { name: 'Ton an' })).toBeVisible()
  expect(await tones('sine')).toBe(0)
  await page.getByRole('button', { name: 'Ton an' }).click()
  await expect(page.getByRole('button', { name: 'Ton aus' })).toBeVisible()
  await expect.poll(() => tones('sine')).toBeGreaterThan(0)

  // Gemerkt: Nach dem Neuladen spielt es weiter, spätestens nach einem Klick irgendwohin
  await page.reload()
  await page.getByLabel('PIN').click()
  await expect(page.getByRole('button', { name: 'Ton aus' })).toBeVisible()

  const anna = await guest(browser)
  await anna.goto(`/live?pin=${live.pin}`)
  await anna.getByLabel('Spitzname').fill('Anna')
  await anna.getByRole('button', { name: /Los geht/ }).click()
  await expect(anna.getByText('Du bist dabei, Anna!')).toBeVisible()
  expect(await tones('square')).toBe(0)
  await page.getByRole('button', { name: 'Starten' }).click()
  await expect.poll(() => tones('square')).toBeGreaterThan(1)

  // Stumm: bleibt auch nach dem Neuladen und einem Klick aus
  await page.getByRole('button', { name: 'Ton aus' }).click()
  await expect(page.getByRole('button', { name: 'Ton an' })).toBeVisible()
  await page.reload()
  await page.getByText(live.title).click()
  await expect(page.getByRole('button', { name: 'Ton an' })).toBeVisible()
  expect(await tones('triangle')).toBe(0)
  await anna.context().close()
})

test('Team-Modus: Teamname, wer mitspielt, Leinwand, Rangliste und CSV', async ({ page, browser }) => {
  const owner = await createAccount()
  await login(page, owner.email)
  await page.goto('/live/neu')
  await page.getByLabel('Titel').fill('Teamquiz')
  await page.getByRole('checkbox', { name: /Team-Modus/ }).check()
  await page.getByText('Fragen aus Text übernehmen').click()
  await page.getByLabel('Fragen und Antworten').fill('Hauptstadt von Frankreich? / Paris / Lyon')
  await page.getByRole('button', { name: 'Übernehmen' }).click()
  await page.getByRole('button', { name: 'Live-Runde anlegen' }).click()
  await expect(page.getByText('Live-Runde angelegt.')).toBeVisible()
  const live = await prisma.liveSession.findFirstOrThrow({ where: { ownerId: owner.id } })
  expect(live.teamMode).toBe(true)
  await expect(page.getByRole('textbox', { name: /Zum Beitreten/ })).toHaveValue(new RegExp(`/live\\?pin=${live.pin}&team=1$`))

  await page.goto(`/live/${live.id}/praesentieren`)
  await expect(page.getByText('Ein Handy pro Team')).toBeVisible()
  await expect(page.getByText('Warte auf Teams …')).toBeVisible()

  const phone = await guest(browser)
  await phone.goto(`/live?pin=${live.pin}&team=1`)
  await phone.getByLabel('Teamname').fill('Quizzly Bears')
  await phone.getByRole('button', { name: /Los geht/ }).click()
  await expect(phone.getByText('Ihr seid dabei, Quizzly Bears!')).toBeVisible()
  await phone.getByLabel(/Wer spielt mit/).fill('  Anna,‮ Ben ')
  await phone.getByRole('button', { name: 'Speichern' }).click()
  await expect(phone.getByText('Gespeichert ✓')).toBeVisible()
  await expect(page.getByRole('heading', { name: '1 Team' })).toBeVisible()
  await expect(page.getByLabel('Teams').getByText('Anna, Ben')).toBeVisible()

  // Ohne team=1 beigetreten (PIN abgetippt): Ab der richtigen PIN steht "Teamname" da - vorher nicht, auch nicht bei falscher
  const second = await guest(browser)
  await second.goto(`/live?pin=${live.pin}`)
  await second.getByLabel('Spitzname').fill('quizzly bears')
  await second.getByRole('button', { name: /Los geht/ }).click()
  await expect(second.getByText('Diesen Teamnamen hat schon ein anderes Team')).toBeVisible()
  await expect(second.getByLabel('Teamname')).toHaveValue('quizzly bears')

  await page.getByRole('button', { name: 'Starten' }).click()
  await expect(page.getByText('0 von 1 Team haben geantwortet')).toBeVisible()
  await phone.getByRole('button', { name: /Paris/ }).click()
  await expect(page.getByLabel('richtig')).toBeVisible()
  await page.getByRole('button', { name: 'Rangliste' }).click()
  await expect(page.getByLabel('Rangliste').getByText('Anna, Ben')).toBeVisible()
  await page.getByRole('button', { name: 'Zum Ergebnis' }).click()
  await expect(page.getByLabel('Siegertreppchen').getByText('Anna, Ben')).toBeVisible()

  await page.goto(`/live/${live.id}/verwalten`)
  await expect(page.getByText('1. Quizzly Bears · Anna, Ben')).toBeVisible()
  const csv = (await load(page, `/live/${live.id}/verwalten/export`)).text
  expect(csv).toMatch(/Platz"?;"?Team"?;"?Punkte"?;"?Wer spielt mit\?/)
  expect(csv).toMatch(/Quizzly Bears"?;"?\d+"?;"?Anna, Ben/)
  await phone.context().close()
  await second.context().close()
})
