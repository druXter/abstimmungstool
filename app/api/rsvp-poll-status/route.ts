// app/api/rsvp-poll-status/route.ts
import { NextResponse } from 'next/server'
import { readLimitedText } from 'suite-kit/web'
import { pollStatus } from '../../lib/poll-status'
import { prisma } from '../../lib/prisma'
import { verifyPollStatusRequest } from '../../lib/rsvp-verification'
import { voterKey } from '../../lib/voter-identity'

/**
 * Kann diese Person hier noch abstimmen, und hat sie schon? (`poll-status`, Gegenstück dort: app/lib/poll-status.ts in
 * rsvp-app). Damit zeigt rsvp-app offene Abstimmungen unter „Mein Konto“. Nur lesen: Ein fremder Termin wird dabei auch
 * nicht als Kandidat vorgemerkt.
 *
 * Antwort `{ open, closesAt, voted }`, bewusst ohne Titel und Ergebnis: Den Link trägt die Verwaltung des Termins frei ein
 * (app/lib/rsvp-binding.ts). `voted` gibt es nur im Modus RSVP und nur für den gebundenen Termin, sonst ist es null - in
 * allen anderen Modi weiß dieses Tool nicht, wer hinter der Adresse abgestimmt hat.
 */
const MAX_BODY = 10_000
const HEADERS = { 'Cache-Control': 'no-store' }
const CLOSED = { open: false, closesAt: null, voted: null }

export async function POST(request: Request) {
  const body = await readLimitedText(request, MAX_BODY)
  if (body === null) return NextResponse.json({ error: 'too large' }, { status: 413, headers: HEADERS })
  const message = verifyPollStatusRequest(body)
  if (!message) return NextResponse.json({ error: 'invalid' }, { status: 401, headers: HEADERS })

  const poll = await prisma.poll.findUnique({
    where: { id: message.pollId },
    select: { id: true, voterIdentity: true, assemblyId: true, rsvpEventId: true, closedAt: true, closesAt: true, maxVoters: true }
  })
  if (!poll) return NextResponse.json({ error: 'unknown' }, { status: 404, headers: HEADERS })
  if (poll.assemblyId || pollStatus(poll).state !== 'open') return NextResponse.json(CLOSED, { headers: HEADERS })

  const closesAt = poll.closesAt?.toISOString() ?? null
  if (poll.voterIdentity !== 'RSVP') return NextResponse.json({ open: true, closesAt, voted: null }, { headers: HEADERS })
  // Ohne bestätigte Adresse oder über einen anderen Termin lässt sich hier nicht abstimmen (resolveVoter).
  if (!message.email || poll.rsvpEventId !== message.eventId) return NextResponse.json(CLOSED, { headers: HEADERS })

  const voted = (await prisma.vote.count({ where: { pollId: poll.id, voterKey: voterKey('RSVP', message.email) } })) > 0
  if (!voted && poll.maxVoters !== null) {
    const voters = await prisma.vote.findMany({ where: { pollId: poll.id }, distinct: ['voterKey'], select: { voterKey: true } })
    if (voters.length >= poll.maxVoters) return NextResponse.json(CLOSED, { headers: HEADERS })
  }
  return NextResponse.json({ open: true, closesAt, voted }, { headers: HEADERS })
}
