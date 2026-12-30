import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { BASE_URL, createAccount, createPoll, prisma, uniqueEmail } from './helpers'
import { TEST_RSVP_SECRET } from '../../playwright.config'

// Stand einer Abstimmung für „Mein Konto“ in rsvp-app (POST /api/rsvp-poll-status, README "Token-Format"): offen, Ende und ob
// die Person schon abgestimmt hat - nie Titel oder Ergebnis, und nur für den gebundenen Termin.

function sign(payload: object, secret = TEST_RSVP_SECRET): string {
  const iat = Math.floor(Date.now() / 1000)
  const part = Buffer.from(JSON.stringify({ aud: new URL(BASE_URL).origin, iat, exp: iat + 60, typ: 'poll-status', ...payload })).toString('base64url')
  return `${part}.${createHmac('sha256', secret).update(part).digest('base64url')}`
}

const HOUR = 60 * 60 * 1000
const CLOSED = { open: false, closesAt: null, voted: null }

test('nennt der gebundenen Terminseite, ob offen ist und ob die Person schon abgestimmt hat', async ({ request }) => {
  const owner = await createAccount()
  const email = uniqueEmail('gast')
  const closesAt = new Date(Date.now() + HOUR)
  const ask = async (pollId: string, over: object = {}) => {
    const response = await request.post('/api/rsvp-poll-status', { headers: { 'content-type': 'text/plain' }, data: sign({ pollId, eventId: 'ev-1', email, ...over }) })
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toBe('no-store')
    return response.json()
  }
  const vote = (poll: Awaited<ReturnType<typeof createPoll>>, address: string) =>
    prisma.vote.create({ data: { pollId: poll.id, optionId: poll.options[0].id, identityKind: 'RSVP', voterKey: `rsvp:${address}` } })

  const poll = await createPoll(owner.id, { voterIdentity: 'RSVP', rsvpEventId: 'ev-1', closesAt })
  expect(await ask(poll.id)).toEqual({ open: true, closesAt: closesAt.toISOString(), voted: false })
  await vote(poll, uniqueEmail('andere'))
  expect(await ask(poll.id)).toMatchObject({ voted: false })
  await vote(poll, email)
  // Schreibweise der Adresse egal, wie beim Abstimmen
  expect(await ask(poll.id, { email: email.toUpperCase() })).toEqual({ open: true, closesAt: closesAt.toISOString(), voted: true })

  // Fremder Termin oder keine Adresse: Darüber ließe sich nicht abstimmen, und niemand erfährt, wer abgestimmt hat
  expect(await ask(poll.id, { eventId: 'ev-fremd' })).toEqual(CLOSED)
  expect(await ask(poll.id, { email: null })).toEqual(CLOSED)

  // Noch kein Termin bestätigt: nicht offen, und die Nachfrage merkt auch keinen vor
  const unbound = await createPoll(owner.id, { voterIdentity: 'RSVP' })
  expect(await ask(unbound.id)).toEqual(CLOSED)
  expect(await prisma.rsvpEventCandidate.count({ where: { pollId: unbound.id } })).toBe(0)

  // Höchstzahl erreicht: für Neue zu, wer schon abgestimmt hat, darf ändern
  const full = await createPoll(owner.id, { voterIdentity: 'RSVP', rsvpEventId: 'ev-1', maxVoters: 1 })
  expect(await ask(full.id)).toEqual({ open: true, closesAt: null, voted: false })
  await vote(full, email)
  expect(await ask(full.id)).toMatchObject({ open: true, voted: true })
  expect(await ask(full.id, { email: uniqueEmail('spaet') })).toEqual(CLOSED)

  // Vorbei: abgelaufen (der Cron hat noch nicht geschlossen) und geschlossen
  for (const over of [{ closesAt: new Date(Date.now() - HOUR) }, { closedAt: new Date() }]) {
    expect(await ask((await createPoll(owner.id, { voterIdentity: 'RSVP', rsvpEventId: 'ev-1', ...over })).id)).toEqual(CLOSED)
  }

  // Offen für alle: nur, dass sie läuft - wer abgestimmt hat, weiß das Tool nicht
  expect(await ask((await createPoll(owner.id, { voterIdentity: 'COOKIE', accessCode: 'geheim' })).id)).toEqual({ open: true, closesAt: null, voted: null })
})

test('nur signiert von rsvp-app, für genau diese Anfrage', async ({ request }) => {
  const owner = await createAccount()
  const poll = await createPoll(owner.id, { voterIdentity: 'RSVP', rsvpEventId: 'ev-1' })
  const fields = { pollId: poll.id, eventId: 'ev-1', email: uniqueEmail('gast') }
  const post = async (data: string) => (await request.post('/api/rsvp-poll-status', { headers: { 'content-type': 'text/plain' }, data })).status()

  expect(await post(sign(fields))).toBe(200)
  expect(await post(sign({ ...fields, pollId: 'gibt-es-nicht' }))).toBe(404)
  const now = Math.floor(Date.now() / 1000)
  for (const bad of [
    'unfug', sign(fields, 'falsches-secret'), sign({ ...fields, typ: 'poll-access', attending: true }), sign({ ...fields, aud: 'https://anderswo.example' }),
    sign({ ...fields, exp: now - 5 }), sign({ ...fields, exp: now + 600 })
  ]) expect(await post(bad)).toBe(401)
  expect(await post('x'.repeat(11_000))).toBe(413)
  expect((await request.get('/api/rsvp-poll-status')).status()).toBe(405)
})
