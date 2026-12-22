import { hintClass, Notice, SubmitButton } from '../ui/kit'
import { joinLive } from '../live-actions'

export const dynamic = 'force-dynamic'

// Rückmeldungen von joinLive (?fehler=...). Nur feste Texte.
const ERRORS: Record<string, string> = {
  pin: 'Zu dieser PIN läuft gerade keine Live-Runde. Bitte prüfe die Zahl auf der Leinwand.',
  gesperrt: 'Zu viele falsche PINs von deinem Netzwerk aus. Bitte warte eine Viertelstunde.',
  zu: 'Der Beitritt zu dieser Runde ist gerade gesperrt.',
  name: 'Bitte gib einen Spitznamen ein.',
  vergeben: 'Diesen Spitznamen hat schon jemand in dieser Runde - bitte wähle einen anderen.',
  viele: 'Von deinem Netzwerk aus sind schon sehr viele beigetreten. Bitte versuche es später erneut.',
  voll: 'Diese Runde ist voll.'
}
const TEAM_ERRORS: Record<string, string> = {
  name: 'Bitte gebt einen Teamnamen ein.',
  vergeben: 'Diesen Teamnamen hat schon ein anderes Team - bitte wählt einen anderen.'
}

/**
 * Beitritt zu einer Live-Runde: PIN von der Leinwand (oder per QR-Code vorausgefüllt) und Spitzname. `team` steht im
 * Link einer Runde im Team-Modus und ändert nur die Beschriftung - aus der PIN wird sie nicht abgeleitet, sonst ließen
 * sich hier ohne Drosselung gültige PINs erkennen.
 */
export default async function LiveJoinPage({ searchParams }: { searchParams: Promise<{ pin?: string; name?: string; fehler?: string; team?: string }> }) {
  const { pin, name, fehler, team: teamParam } = await searchParams
  const team = teamParam === '1'
  const error = fehler && Object.hasOwn(ERRORS, fehler) ? (team && TEAM_ERRORS[fehler]) || ERRORS[fehler] : null

  return (
    <main className="bg-gray-50 dark:bg-gray-900 flex items-center justify-center px-4 py-12">
      <form action={joinLive} className="max-w-sm w-full bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm space-y-4 text-gray-900 dark:text-gray-100">
        <h1 className="text-2xl font-semibold">Live-Runde beitreten</h1>
        {error && <Notice tone="error">{error}</Notice>}
        {team && <input type="hidden" name="team" value="1" />}
        <div>
          <label htmlFor="live-pin" className="block text-sm font-medium mb-1">PIN</label>
          <input
            id="live-pin" name="pin" required inputMode="numeric" autoComplete="off" pattern="[0-9 ]{6,7}" maxLength={7}
            defaultValue={pin?.replace(/\D/g, '').slice(0, 6)} placeholder="123 456"
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900 text-2xl tracking-widest text-center"
          />
        </div>
        <div>
          <label htmlFor="live-name" className="block text-sm font-medium mb-1">{team ? 'Teamname' : 'Spitzname'}</label>
          <input
            id="live-name" name="nickname" required maxLength={24} autoComplete={team ? 'off' : 'nickname'} defaultValue={name}
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900"
          />
          <p className={hintClass}>
            {team ? 'Ein Handy pro Team. ' : ''}Erscheint auf der Leinwand und in der Rangliste. Kein Konto nötig.
          </p>
        </div>
        <SubmitButton>Los geht&apos;s</SubmitButton>
      </form>
    </main>
  )
}
