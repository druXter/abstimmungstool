import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '../../../lib/prisma'
import { baseUrl } from '../../../lib/base-url'
import { ensurePin, loadView, screenKeyMatches, settleQuestion } from '../../../lib/live'
import Presenter from '../praesentieren/presenter'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Bildschirm', robots: { index: false, follow: false } }

/**
 * Bildschirm einer Live-Runde für TV oder Beamer (schema.prisma LiveSession.screenKey): die Leinwand ohne Anmeldung,
 * nur mit dem Bildschirm-Link (?k=…), und ohne Knöpfe - gesteuert wird von "Leinwand öffnen" auf einem anderen Gerät.
 */
export default async function ScreenPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string | string[] }> }) {
  const { id } = await params
  const { k } = await searchParams
  const session = await prisma.liveSession.findUnique({ where: { id } })
  if (!session || !screenKeyMatches(session.screenKey, k)) notFound()

  // Wie beim Öffnen der Leinwand: Eine vom Cleanup freigegebene PIN wird neu vergeben.
  await ensurePin(session)
  await settleQuestion(id)
  const view = await loadView(id, null, true)
  if (!view) notFound()

  return <Presenter sessionId={id} initial={view} joinUrl={`${baseUrl()}/live`} screenKey={session.screenKey!} />
}
