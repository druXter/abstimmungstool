import { notFound, redirect } from 'next/navigation'
import { prisma } from '../../../lib/prisma'
import { getCurrentUser } from '../../../lib/auth'
import { baseUrl } from '../../../lib/base-url'
import { formatNumber, getLiveLevel, LIVE_KIND_LABELS, loadLiveResults } from '../../../lib/live'
import { copyLive, deleteLive, resetLive, shareLive, unshareLive, updateLiveScreen } from '../../../live-actions'
import { canCreatePolls } from '../../../lib/permissions'
import QrCode from '../../../ui/qr-code'
import { buttonClass, Card, inputClass, Stat, CopyableField, ConfirmForm, Notice } from '../../../ui/kit'
import LiveFrame from '../live-frame'
import { ANSWER_STYLES, AnswerShape } from '../../shapes'
import { EstimateSummary, points, QuestionImage, RankingList, TextAnswerList, WordCloud } from '../../displays'

export const dynamic = 'force-dynamic'

const SHARE_ERRORS: Record<string, string> = {
  unbekannt: 'Zu dieser E-Mail-Adresse gibt es kein Konto. Lade die Person zuerst unter "Konten" ein.',
  owner: 'Diese Person besitzt die Live-Runde bereits.'
}

/**
 * Übersicht einer Live-Runde (docs/KONZEPT-OBERFLAECHE.md): Kennzahlen, Beitrittsdaten, Rangliste, Ergebnisse mit
 * CSV-Export, darunter gemeinsam moderieren, neu starten und löschen - für Owner, Admins und Konten mit Freigabe.
 * Löschen und Teilen nur Owner und Admins (getLiveLevel). Leinwand und Reiter im Rahmen (live-frame.tsx).
 */
export default async function ManageLivePage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ angelegt?: string; gespeichert?: string; neu?: string; fehler?: string; geteilt?: string; teilenFehler?: string; bildschirm?: string; bildschirmAus?: string }>
}) {
  const { id } = await params
  const { angelegt, gespeichert, neu, fehler, geteilt, teilenFehler, bildschirm, bildschirmAus } = await searchParams
  const session = await prisma.liveSession.findUnique({
    where: { id },
    include: {
      _count: { select: { players: true, suggestions: true } },
      owner: { select: { email: true, name: true } },
      access: { select: { id: true, user: { select: { email: true, name: true } } }, orderBy: { createdAt: 'asc' } }
    }
  })
  if (!session) notFound()

  const user = await getCurrentUser()
  const level = await getLiveLevel(user, session)
  if (!level) {
    if (!user) redirect(`/anmelden?next=${encodeURIComponent(`/live/${id}/verwalten`)}`)
    notFound()
  }
  const isOwner = level === 'owner'

  const { questions, standings } = await loadLiveResults(id)
  const played = questions.some(q => q.responses.length > 0)
  const hasQuiz = questions.some(q => q.quiz)
  const canCopy = !!user && canCreatePolls(user)
  const joinLink = `${baseUrl()}/live?pin=${session.pin}${session.teamMode ? '&team=1' : ''}`
  const hidden = <input type="hidden" name="sessionId" value={id} />
  const screenLink = session.screenKey ? `${baseUrl()}/live/${id}/bildschirm?k=${session.screenKey}` : null

  return (
    <LiveFrame session={session} isOwner={isOwner} editable={!played} screenLink={screenLink}>
      <div className="space-y-6">
        {angelegt === '1' && <Notice tone="success">Live-Runde angelegt. Öffne die Leinwand, sobald alle im Raum sind.</Notice>}
        {gespeichert === '1' && <Notice tone="success">Änderungen gespeichert.</Notice>}
        {neu === '1' && <Notice tone="success">Zurück in der Lobby - mit neuer PIN, ohne Teilnehmende und Antworten.</Notice>}
        {geteilt === '1' && <Notice tone="success">Freigabe hinzugefügt.</Notice>}
        {teilenFehler && Object.hasOwn(SHARE_ERRORS, teilenFehler) && <Notice tone="error">{SHARE_ERRORS[teilenFehler]}</Notice>}
        {bildschirm === '1' && <Notice tone="success">Bildschirm-Link erzeugt - ein älterer gilt nicht mehr.</Notice>}
        {bildschirmAus === '1' && <Notice tone="success">Bildschirm-Link abgeschaltet.</Notice>}
        {fehler === 'gespielt' && <Notice tone="warning">Es wurde schon geantwortet - Fragen lassen sich erst nach &quot;Neu starten&quot; wieder ändern.</Notice>}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Fragen" value={questions.length} hint={!hasQuiz ? 'ohne Punkte' : session.golf ? 'Minigolf: wenigste Punkte gewinnen' : 'Quiz mit Punkten'} />
          <Stat label={session.teamMode ? 'Teams' : 'Teilnehmende'} value={session._count.players} testId="stat-players" />
          <Stat label="Antworten" value={questions.reduce((sum, q) => sum + q.responses.length, 0)} />
          <Stat label="PIN" value={session.pin ? <span className="tabular-nums">{session.pin.replace(/(\d{3})(\d{3})/, '$1 $2')}</span> : '–'} hint={session.pin ? undefined : 'Runde beendet'} />
        </div>

        {session.pin && (
          <Card className="space-y-4">
            <h2 className="font-semibold">Zum Beitreten</h2>
            <CopyableField label="Zum Beitreten (oder PIN auf der Leinwand)" value={joinLink} />
            <details className="text-sm text-gray-600 dark:text-gray-400">
              <summary className="cursor-pointer">QR-Code zum Beitreten</summary>
              <div className="mt-2"><QrCode value={joinLink} label="QR-Code zum Beitreten" /></div>
            </details>
          </Card>
        )}

        <Card className="space-y-3">
          <h2 id="bildschirm" className="font-semibold">Bildschirm</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Für TV oder Beamer: zeigt die Leinwand ohne Anmeldung und ohne Knöpfe, nur mit dem Link. Gesteuert wird über
            &quot;Leinwand öffnen&quot; auf einem anderen Gerät, etwa dem Handy - der Bildschirm zieht mit.
          </p>
          {screenLink && (
            <>
              <CopyableField value={screenLink} label="Bildschirm-Link" />
              <details className="text-sm text-gray-600 dark:text-gray-400">
                <summary className="cursor-pointer">QR-Code zum Bildschirm-Link</summary>
                <div className="mt-2"><QrCode value={screenLink} label="QR-Code zum Bildschirm-Link" /></div>
              </details>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <form action={updateLiveScreen}>
              {hidden}
              <button type="submit" name="intent" value="new" className={buttonClass(screenLink ? 'secondary' : 'primary', 'sm')}>{screenLink ? 'Neuen Link erzeugen' : 'Bildschirm-Link erzeugen'}</button>
            </form>
            {screenLink && (
              <form action={updateLiveScreen}>
                {hidden}
                <button type="submit" name="intent" value="off" className={buttonClass('secondary', 'sm')}>Abschalten</button>
              </form>
            )}
          </div>
        </Card>

        {hasQuiz && standings.length > 0 && (
          <Card className="space-y-3">
            <h2 className="font-semibold">Rangliste</h2>
            <ol className="divide-y divide-gray-100 dark:divide-gray-700 text-sm">
              {standings.map(row => (
                <li key={row.playerId} className="py-1.5 flex justify-between gap-3">
                  <span>{row.rank}. {row.nickname}{row.members && <span className="text-gray-500 dark:text-gray-400"> · {row.members}</span>}</span>
                  <span className="tabular-nums text-gray-600 dark:text-gray-400">{points(row.score)}</span>
                </li>
              ))}
            </ol>
          </Card>
        )}

        <Card className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{played ? 'Ergebnisse' : 'Fragen'}</h2>
            {played && <a href={`/live/${id}/verwalten/export`} className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300">CSV-Export ↓</a>}
          </div>
          {session.golf && session.phase !== 'FINISHED' && (session.suggestOpen || session._count.suggestions > 0) && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Warteliste: {session._count.suggestions === 1 ? '1 Vorschlag' : `${session._count.suggestions} Vorschläge`} von Teilnehmenden
              {session.suggestOpen ? '' : ' (für neue geschlossen)'}. Übernehmen und ablehnen kannst du sie auf der Leinwand.
            </p>
          )}
          {questions.map((q, i) => {
            const total = q.responses.length
            return (
              <section key={q.id} className="space-y-2">
                <h3 className="font-medium">
                  {i + 1}. {q.text}
                  <span className="ml-2 text-xs font-normal text-gray-500 dark:text-gray-400">
                    {LIVE_KIND_LABELS[q.kind]} · {q.timeLimit ? `${q.timeLimit} s` : 'ohne Zeitlimit'}{q.quiz && q.kind !== 'GUESS' ? ' · Quiz' : ''}{played ? ` · ${total} Antwort${total === 1 ? '' : 'en'}` : ''}
                  </span>
                </h3>
                <QuestionImage imageId={q.imageId} className="max-h-32" />

                {(q.kind === 'CHOICE' || q.kind === 'MULTI') && (
                  <ul className="space-y-1.5">
                    {q.answers.map((a, j) => {
                      const count = q.counts.get(a.id) ?? 0
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0
                      return (
                        <li key={a.id}>
                          <div className="flex items-center gap-2 text-sm">
                            <span className={`${ANSWER_STYLES[j % ANSWER_STYLES.length].bg} rounded p-1`}><AnswerShape index={j} className="w-3 h-3" /></span>
                            <span className={`grow ${a.isCorrect ? 'font-semibold text-green-800 dark:text-green-200' : ''}`}>{a.label}{a.isCorrect && ' ✓'}</span>
                            {played && <span className="text-gray-500 dark:text-gray-400 tabular-nums">{count} · {pct}%</span>}
                          </div>
                          {played && (
                            <div className="ml-7 mt-1 w-[calc(100%-1.75rem)] bg-gray-100 dark:bg-gray-700 rounded h-1.5 overflow-hidden">
                              <div className={`${ANSWER_STYLES[j % ANSWER_STYLES.length].bar} h-1.5`} style={{ width: `${pct}%` }} />
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}

                {q.kind === 'RANKING' && (
                  played ? (
                    <RankingList rows={q.ranking} solution={q.quiz ? q.answers.map(a => a.id) : null} tone="light" />
                  ) : (
                    <ol className="list-decimal ml-5 text-sm space-y-0.5">
                      {q.answers.map(a => <li key={a.id}>{a.label}</li>)}
                      {q.quiz && <li className="list-none -ml-5 text-xs text-gray-500 dark:text-gray-400">Quiz: Diese Reihenfolge ist die Lösung, die Handys zeigen sie gemischt.</li>}
                    </ol>
                  )
                )}

                {q.kind === 'ESTIMATE' && (
                  <p className="text-sm text-gray-700 dark:text-gray-300">
                    {q.target !== null && <><span className="font-semibold text-green-800 dark:text-green-200">Richtig: {formatNumber(q.target)}{q.unit ? ` ${q.unit}` : ''}</span>{played && ' · '}</>}
                    {played && <EstimateSummary stats={q.estimate} unit={q.unit} />}
                  </p>
                )}

                {q.kind === 'GUESS' && total > 0 && (
                  <p className="text-sm text-gray-700 dark:text-gray-300">
                    {!q.guess
                      ? 'Läuft gerade: Das Ergebnis steht erst nach der Auflösung hier, damit alle anonym bleiben.'
                      : q.guess.yes === null
                        ? 'Zu wenige Antworten (mindestens 3): kein Ergebnis, damit alle anonym bleiben. Die Frage zählt nicht.'
                        : <><span className="font-semibold text-green-800 dark:text-green-200">{q.guess.yes} von {total} sagen Ja</span> · <EstimateSummary stats={q.estimate} unit={null} /></>}
                  </p>
                )}

                {q.kind === 'WORDCLOUD' && played && <WordCloud words={q.words} tone="light" max={2} min={0.85} />}

                {q.kind === 'TEXT' && (
                  <TextAnswerList accepted={q.answers.filter(a => a.isCorrect).map(a => a.label)} answers={q.textAnswers} tone="light" />
                )}
              </section>
            )
          })}
        </Card>

        {isOwner && (
          <Card className="space-y-3">
            <h2 className="font-semibold">Gemeinsam moderieren</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Andere Konten dürfen dann präsentieren, bearbeiten, neu starten und exportieren - nicht löschen oder weiter teilen.
            </p>
            {session.access.length > 0 && (
              <ul className="divide-y divide-gray-100 dark:divide-gray-700 border border-gray-200 dark:border-gray-700 rounded-lg text-sm" aria-label="Freigaben">
                {session.access.map(a => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="truncate">{a.user.name ? `${a.user.name} (${a.user.email})` : a.user.email}</span>
                    <form action={unshareLive}>
                      <input type="hidden" name="accessId" value={a.id} />
                      <button type="submit" className="text-sm font-medium text-red-700 dark:text-red-300 hover:underline">Entfernen</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={shareLive} className="flex gap-2">
              {hidden}
              <label htmlFor="live-share-email" className="sr-only">E-Mail-Adresse des Kontos</label>
              <input id="live-share-email" type="email" name="email" required placeholder="E-Mail-Adresse eines Kontos" className={inputClass.replace('w-full', 'min-w-0 grow')} />
              <button type="submit" className={buttonClass('primary')}>Teilen</button>
            </form>
          </Card>
        )}

        {((session.phase !== 'LOBBY' || session._count.players > 0) || isOwner || canCopy) && (
          <Card className="space-y-3">
            <h2 className="font-semibold">Weitere Aktionen</h2>
            <div className="flex flex-wrap gap-3">
              {(session.phase !== 'LOBBY' || session._count.players > 0) && (
                <ConfirmForm action={resetLive} message="Neu starten? Teilnehmende, ihre Vorschläge und alle Antworten dieser Runde werden gelöscht, es gibt eine neue PIN.">
                  {hidden}
                  <button type="submit" className={buttonClass('secondary')}>↺ Neu starten</button>
                </ConfirmForm>
              )}
              {canCopy && (
                <form action={copyLive}>
                  {hidden}
                  <button type="submit" className={buttonClass('secondary')}>Duplizieren</button>
                </form>
              )}
              {isOwner && (
                <ConfirmForm action={deleteLive} message="Live-Runde inklusive aller Antworten unwiderruflich löschen?">
                  {hidden}
                  <button type="submit" className={buttonClass('danger')}>Löschen</button>
                </ConfirmForm>
              )}
            </div>
            {(session.phase !== 'LOBBY' || session._count.players > 0) && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Neu starten führt zurück in die Lobby: neue PIN, Teilnehmende und Antworten werden gelöscht, die Fragen bleiben{session.golf && ' (auch die aus der Warteliste übernommenen)'}.
              </p>
            )}
            {canCopy && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Duplizieren legt eine neue Runde mit denselben Fragen und Bildern zum Abwandeln an - die Ergebnisse dieser Runde bleiben hier.
              </p>
            )}
          </Card>
        )}
      </div>
    </LiveFrame>
  )
}
