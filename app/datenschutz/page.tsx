// app/datenschutz/page.tsx
import Link from 'next/link'

// ENTWURF: Beschreibt, was dieses Tool tatsächlich speichert und verarbeitet (Stand: Konten/
// Föderation, Teilnehmendenkonten aus rsvp-app, alle Stimmmodi COOKIE/LINK/EMAIL/ACCOUNT/RSVP, Live-Runden und Fragebögen auch eingebettet, 2026-10-14; KI-Zusammenfassung über OpenAI, 2026-11-02; Sicherheitsprüfung, 2026-11-14; Termin-Bestätigung mit rsvp-app, 2026-11-15; Live-Ticker, 2026-12-11; Live-Runden mit Team-Modus, KI-Fragen und Ton, 2026-12-22; Teilnehmendenkonten auch aus dem Tool Konto, 2026-12-25; Live-Runden als Minigolf samt Warteliste, 2026-12-29; Stand für „Mein Konto“ in rsvp-app, 2026-12-30). Er ersetzt keine Rechtsberatung - vor dem Einsatz mit
// Externen bitte einmal juristisch/durch die Datenschutzbeauftragten prüfen lassen und
// bei jeder Änderung der Datenverarbeitung (neue Felder, neue Verbindungen zu anderen
// Tools der Suite, Speicherfristen) mitpflegen.
//
// Liest Verantwortlichen- und Infrastruktur-Angaben zur Laufzeit aus der (nicht
// versionierten) .env, analog zu app/impressum/page.tsx - force-dynamic verhindert, dass
// Next die Platzhalter beim Docker-Build dauerhaft in die statische HTML einbrennt.
export const dynamic = 'force-dynamic'

export default function DatenschutzPage() {
  const name = process.env.IMPRESSUM_NAME || '[Dein Vorname] [Dein Nachname]'
  const street = process.env.IMPRESSUM_STREET || '[Deine Straße und Hausnummer]'
  const zip = process.env.IMPRESSUM_ZIP || '[PLZ]'
  const city = process.env.IMPRESSUM_CITY || '[Ort]'
  const email = process.env.IMPRESSUM_EMAIL || '[Deine E-Mail-Adresse]'
  const phone = process.env.IMPRESSUM_PHONE || '[Deine Telefonnummer - Optional]'
  const smtpHost = process.env.SMTP_HOST || '[E-Mail-Server noch nicht konfiguriert]'

  return (
    <main className="bg-gray-50 dark:bg-gray-900 py-8 px-4">
      <div className="max-w-3xl mx-auto bg-white dark:bg-gray-800 p-6 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm text-gray-800 dark:text-gray-200 space-y-6">
        <h1 className="text-3xl font-semibold border-b pb-4">Datenschutzerklärung</h1>

        <div>
          <h2 className="font-semibold text-lg">1. Verantwortlicher</h2>
          <p className="mt-2">
            Verantwortlicher im Sinne der Datenschutz-Grundverordnung (DSGVO) für die Datenverarbeitung auf dieser
            Website ist:
          </p>
          <p className="mt-2">
            {name}<br />
            {street}<br />
            {zip} {city}<br />
            E-Mail: {email}<br />
            Telefon: {phone}
          </p>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Weitere Angaben findest du im <Link href="/impressum" className="underline">Impressum</Link>.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">2. Worum es geht</h2>
          <p className="mt-2">
            Mit dieser Anwendung lassen sich Abstimmungen in einer Gruppe durchführen (z.B. &quot;Wohin gehen wir am
            Mittwoch?&quot;), Live-Runden im Raum (Quiz oder Umfrage Frage für Frage) und Fragebögen (z.B. Feedback nach
            einem Event), die auch in andere Apps eingebettet sein können. <strong>Zum Abstimmen, Mitspielen und
            Ausfüllen brauchst du in der Regel kein Konto.</strong> Ausnahme sind Abstimmungen &quot;nur mit
            Konto&quot; - dort genügt auch dein Teilnehmendenkonto aus einem verbundenen Tool (Punkt 4). Ein Konto hier
            (Verwaltungskonto) brauchen nur Personen, die Abstimmungen, Live-Runden oder Fragebögen anlegen oder verwalten. Wir
            verarbeiten nur, was dafür nötig ist (Art. 6 Abs. 1 lit. b und f
            DSGVO - Durchführung der Abstimmung bzw. Betrieb und Sicherheit der Anwendung), und nur dann, wenn die
            jeweilige Funktion genutzt wird.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">3. Abstimmen, Live-Runden und Fragebögen (ohne Konto)</h2>
          <p className="mt-2">
            Beim Abstimmen speichern wir deine Auswahl und einen Zeitstempel. Damit du deine Auswahl später ändern
            kannst und nicht mehrfach im selben Browser abstimmst, legen wir in deinem Browser eine zufällige Kennung
            ab (Cookie <code>voter_token</code>, ein Jahr gültig). Sie enthält weder deinen Namen noch deine
            E-Mail-Adresse und ist nicht mit dir als Person verknüpft. Löschst du das Cookie, verlierst du den Bezug zu
            deiner bisherigen Stimme.
          </p>
          <p className="mt-2">
            <strong>Name (optional):</strong> Die Ersteller:in kann verlangen, dass du beim Abstimmen einen Namen
            angibst. Wir speichern ihn dann zusammen mit deiner Stimme; er wird nicht überprüft. Wer die Abstimmung
            verwaltet, sieht ihn - und, falls &quot;Abstimmende namentlich anzeigen&quot; aktiv ist, alle auf der
            Ergebnisseite. Das Abstimmformular weist dich darauf hin.
          </p>
          <p className="mt-2">
            <strong>Zugangscode (optional):</strong> Ist eine Abstimmung mit einem Zugangscode geschützt und du gibst
            ihn richtig ein, merkt sich dein Browser das (Cookie <code>poll_access_…</code>, siehe Punkt 9). Es enthält
            nur einen Prüfwert, weder den Code selbst noch Angaben zu dir.
          </p>
          <p className="mt-2">
            <strong>Live-Runden (Quiz/Umfrage im Raum):</strong> Trittst du einer Live-Runde mit PIN bei, speichern wir
            den von dir gewählten <strong>Spitznamen</strong>, deine Antworten, die Zeit vom Beginn der Frage bis zu
            deiner Antwort und die daraus berechneten Punkte. Dein Browser bekommt eine zufällige Kennung (Cookie{' '}
            <code>live_…</code>, 12 Stunden, siehe Punkt 9), bei uns liegt nur ein nicht umkehrbarer Hash davon. Der
            Spitzname ist für alle im Raum auf der Leinwand und in der Rangliste sichtbar - auch auf einem Bildschirm,
            den die Verwaltung per Link ohne Anmeldung öffnet (etwa einem TV); wer die Runde verwaltet,
            sieht zusätzlich auf der Verwaltungsseite die Rangliste mit allen Punkten und jede einzelne Antwort (auch
            als CSV-Export); das gilt auch für Konten, mit denen die Runde zum gemeinsamen Moderieren geteilt ist.
            Wähle daher am besten keinen vollen Namen. Spielt ihr in Teams, gilt das für den Teamnamen und für die
            freiwillige Angabe, wer mitspielt. Ein Konto brauchst du nicht. Bei einer Wortwolke erscheint dein
            Begriff, bei einer Freitext-Frage nach der Auflösung deine Antwort ohne Namen auf der Leinwand; die
            Verwaltung kann einzelne Begriffe und Antworten ausblenden.
          </p>
          <p className="mt-2">
            In einer <strong>Minigolf-Runde</strong> (&quot;Wer hat schon mal …?&quot;) antwortest du mit Ja oder Nein und
            schätzt, wie viele Ja sagen. Dein Ja oder Nein speichern wir nicht bei dir, sondern zählen nur die Ja-Stimmen
            der ganzen Runde. Diese Zahl erscheint erst nach der Auflösung und nur ab 3 Antworten - auch für die
            Verwaltung. Antworten alle gleich, ist damit allerdings auch deine Antwort bekannt. Mit deinem Spitznamen
            gespeichert werden deine Schätzung und die Antwortzeit; auf der Leinwand stehen alle Schätzungen ohne Namen,
            die Punkte mit.
          </p>
          <p className="mt-2">
            Lässt eine Minigolf-Runde <strong>Vorschläge</strong> zu, kannst du eigene Fragen in eine Warteliste stellen. Wer
            die Runde verwaltet, sieht den Text, aber nicht, von wem er kommt. Solange dein Vorschlag wartet, speichern wir,
            dass er von dir ist, damit du ihn sehen und zurückziehen kannst. Wird er übernommen, erscheint er ohne Namen
            als Frage für alle, und diese Zuordnung wird gelöscht. Abgelehnte Vorschläge und solche, die am Ende der Runde
            noch warten, löschen wir ganz. Schreib nichts hinein, was dich oder andere erkennbar macht.
          </p>
          <p className="mt-2">
            <strong>Fragebögen:</strong> Füllst du einen Fragebogen aus, speichern wir deine Antworten (gewählte
            Optionen, Skalenwerte, eingegebene Texte) und wann du sie abgegeben bzw. zuletzt geändert hast - ohne Namen,
            ohne E-Mail-Adresse und ohne IP-Adresse. Ist der Fragebogen <em>anonym</em>, legen wir in deinem Browser
            nichts ab; deine Abgabe lässt sich keinem Gerät zuordnen und auch nicht nachträglich ändern. Gilt
            &quot;einmal pro Gerät&quot;, merkt sich dein Browser die zufällige Kennung <code>voter_token</code> (wie
            oben beim Abstimmen), damit du deine Antworten später ändern kannst. Ist der Fragebogen für{' '}
            <em>Gäste aus rsvp-app</em>, kommst du über &quot;Feedback geben&quot; in rsvp-app hierher: rsvp-app schickt
            uns dabei in einem signierten, höchstens 24 Stunden gültigen Link nur ein Pseudonym deiner Anmeldung (eine
            Zeichenfolge, aus der wir weder deinen Namen noch deine E-Mail-Adresse ableiten können). Wir speichern es
            bei deinen Antworten, damit es eine Antwort pro Gast bleibt und du sie ändern kannst; im Browser legen wir
            dafür nichts ab. Die Antworten sieht nur, wer den
            Fragebogen verwaltet (auch als CSV-Export), einschließlich der Konten, mit denen er geteilt ist. Schreib in
            Freitextfelder daher nichts, woran man dich erkennen soll, wenn du anonym bleiben möchtest. Zum Schutz vor
            automatisierten Massen-Abgaben enthält das Formular eine zufällige Einmal-Kennung; nach dem Absenden merken
            wir uns nur deren Hash, damit sie nicht ein zweites Mal verwendet werden kann (höchstens 24 Stunden).
          </p>
          <p className="mt-2">
            <strong>KI-Zusammenfassung (nur wenn im Fragebogen eingeschaltet):</strong> Wer einen Fragebogen verwaltet,
            kann die Antworten auf Freitext-Fragen von einer KI zu Themen zusammenfassen lassen. Ist das eingeschaltet,
            steht im Fragebogen vor dem Ausfüllen ein Hinweis. Auf Knopfdruck schicken wir dann den Titel des
            Fragebogens, die Frage und die Freitext-Antworten darauf an OpenAI (Punkt 10) - nur Antworten, die nach dem
            Einschalten abgegeben oder geändert wurden und deren Formular den Hinweis schon gezeigt hat (also nach dem
            Einschalten geladen wurde), ohne Kennungen, Zeitpunkte oder andere Antworten. Das Ergebnis
            (Überblick, Themen und welche Antworten dazugehören) speichern wir beim Fragebogen; es wird mit ihm gelöscht
            und auch, sobald Antworten gelöscht werden. OpenAI verwendet die Daten nicht zum Training, speichert die
            Anfrage nicht als Antwortverlauf und bewahrt sie nur bis zu 30 Tage zur Erkennung von Missbrauch auf.
            Rechtsgrundlage ist unser berechtigtes Interesse und das der Veranstalter*innen an einer handhabbaren
            Auswertung vieler Antworten (Art. 6 Abs. 1 lit. f DSGVO). Schreib in Freitextfelder keine Namen oder
            persönlichen Angaben.
          </p>
          <p className="mt-2">
            <strong>Eingebettet in anderen Apps:</strong> Ein Fragebogen kann als eingebetteter Rahmen (iFrame) in einer
            anderen App oder Website erscheinen. Er wird auch dann direkt von dieser Anwendung geladen, und die Antworten
            gehen nur an uns, nicht an die einbettende App. Die einbettende App erfährt von dieser Anwendung lediglich die
            Höhe des Fragebogens (damit sie den Rahmen passend groß darstellen kann). Für die Datenverarbeitung der
            einbettenden App selbst gilt deren eigene Datenschutzerklärung.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">4. Abstimmungen mit bestätigter Identität (optional)</h2>
          <p className="mt-2">
            Ersteller:innen können eine Abstimmung so einstellen, dass nur Personen abstimmen können, die über die
            Anwendung <em>rsvp-app</em> als zugesagt bestätigt sind (&quot;eine Stimme pro Person&quot;). Dann
            speichern wir statt der zufälligen Kennung die <strong>von rsvp-app bestätigte E-Mail-Adresse</strong>
            zusammen mit deiner Stimme. Hast du deine Zusage später zurückgezogen, meldet rsvp-app das, und deine
            Stimme wird entfernt. Damit &quot;Mein Konto&quot; dir offene Abstimmungen zeigen kann, fragt rsvp-app mit dieser
            Adresse nach, ob die Abstimmung noch läuft und ob du schon abgestimmt hast; wofür du gestimmt hast, teilen wir
            dabei nicht mit, und die Anfrage speichern wir nicht.
          </p>
          <p className="mt-2">
            Ebenso kann eine Abstimmung <strong>nur mit Konto</strong> möglich sein. Dann speichern wir zu deiner
            Stimme die Kennung deines Kontos und deinen Kontonamen (ohne Namen deine E-Mail-Adresse). Wird dein Konto
            gelöscht, bleibt die Stimme gezählt, der Name wird aber entfernt.
          </p>
          <p className="mt-2">
            <strong>Mit deinem Teilnehmendenkonto (optional):</strong> Ist es eingerichtet, kannst du bei
            einer solchen Abstimmung auch mit deinem Konto aus dem Tool <em>Konto</em> oder aus <em>rsvp-app</em>{' '}
            (&quot;Mein Konto&quot;) abstimmen; welches es ist, steht auf dem Knopf. Nach
            deiner Zustimmung dort übermittelt das andere Tool uns eine etwa eine Minute gültige, digital signierte Bestätigung
            mit <strong>deinem Namen und einer Kennung, die nur für dieses Tool gilt</strong> - keine E-Mail-Adresse und
            keine anderen Angaben. Wir speichern Name, Kennung und den Zeitpunkt deiner letzten Anmeldung;
            deine Stimme speichern wir mit deinem Namen. Dein Browser bekommt dafür eine Anmeldung als Cookie{' '}
            <code>__Host-participant</code> (24 Stunden, siehe Punkt 9). Ein Konto mit Verwaltungsrechten entsteht
            dabei nicht. Rechtsgrundlage ist die Durchführung der Abstimmung (Art. 6 Abs. 1 lit. b DSGVO).
          </p>
          <p className="mt-2">
            <strong>Bestätigte E-Mail-Adresse:</strong> Bei einer so eingestellten Abstimmung gibst du deine
            E-Mail-Adresse an und bekommst einen Bestätigungslink. Wir speichern die Adresse, den Zeitpunkt der
            Anfrage und der Bestätigung sowie - nur als nicht umkehrbaren Hash - den Link und eine Kennung, die dein
            Browser nach der Bestätigung als Cookie <code>poll_email_…</code> behält (siehe Punkt 9). Deine Stimme
            wird mit der Adresse gespeichert. Nie bestätigte Anfragen löschen wir nach Ablauf des Links (24 Stunden),
            spätestens beim nächsten täglichen Aufräumen.
          </p>
          <p className="mt-2">
            <strong>Persönliche Stimmlinks:</strong> Die Verwaltung einer Abstimmung kann für jede eingeladene Person
            einen eigenen Link ausstellen. Dafür speichern wir den von ihr eingetragenen Namen (oder eine laufende
            Nummer) und, falls angegeben, die E-Mail-Adresse, an die der Link verschickt wird - vom Link selbst nur einen
            nicht umkehrbaren Hash. Zu jedem Link merken wir uns, ob damit schon abgestimmt wurde (für die
            Beteiligungsübersicht der Verwaltung). Normalerweise hängt deine Stimme an deinem Link, die Verwaltung
            sieht also, wofür du gestimmt hast. Bei einer <strong>geheimen Wahl</strong> speichern wir nur, dass
            abgestimmt wurde; die Stimme selbst lässt sich ohne deinen Link keiner Person zuordnen, und einen
            Zwischenstand zeigen wir bis zum Ende niemandem, auch der Verwaltung nicht. Wer die Links verteilt, kennt
            sie allerdings und könnte mit deinem Link nachsehen.
          </p>
          <p className="mt-2">
            Die E-Mail-Adressen bzw. Namen sehen die Ersteller:in und Personen mit Verwaltungs-Freigabe auf der Verwaltungsseite.
            Nur wenn die Ersteller:in die Option &quot;Abstimmende namentlich anzeigen&quot; aktiviert, sind sie auch
            auf der öffentlichen Ergebnisseite sichtbar. Die Abstimmungsseite weist dich darauf hin; wer mit dem Hinweis
            &quot;öffentlich bleibt das Ergebnis anonym&quot; abgestimmt hat, erscheint auch später nicht öffentlich mit
            Namen.
          </p>
          <p className="mt-2">
            <strong>Terminabstimmungen:</strong> Legt die Verwaltung nach einer Terminabstimmung den Termin fest,
            informieren wir alle Abstimmenden, die wir erreichen können (Push-Mitteilung bei Konten mit eingeschalteten
            Mitteilungen, sonst eine Mail an die bestätigte bzw. beim Stimmlink hinterlegte Adresse; bei anonymer
            Abstimmung niemanden). Ist die Abstimmung mit rsvp-app verbunden, melden wir dorthin den Termin, den Titel
            und die Konto-Kennung der Person, der die Abstimmung gehört (damit dort ggf. ein Event für sie entsteht), die
            Kennungen der rsvp-app-Events, die sie als ihre bestätigt hat, sowie nicht umkehrbare Prüfwerte (SHA-256-Hashes) der Adressen, die wir selbst informieren - nur damit
            niemand dieselbe Nachricht doppelt bekommt.
          </p>
          <p className="mt-2">
            <strong>Sitzungen (Versammlungen, optional):</strong> Bei einer Mitgliederversammlung o. ä. trittst du über
            deinen Termin in rsvp-app bei (&quot;Zur Sitzung&quot;). rsvp-app übermittelt uns dafür eine kurz gültige,
            digital signierte Bestätigung mit <strong>deinem Namen und einer Kennung, die nur für diese Sitzung
            gilt</strong> - keine E-Mail-Adresse. Wir speichern Name und Kennung als Mitglied der Sitzung, dazu die
            Abstimmungen der Sitzung, an denen du teilgenommen hast, und deine Wortmeldungen auf der Rednerliste (für
            alle Mitglieder sichtbar). Ist eingestellt, dass nur Anwesende abstimmen, fragen wir bei rsvp-app ab, wer
            gerade eingecheckt ist (rsvp-app antwortet nur mit den Kennungen). Bei einer <strong>geheimen
            Abstimmung</strong> lässt sich deine Stimme keinem Mitglied zuordnen, gespeichert wird nur, dass du
            teilgenommen hast; bei einer <strong>namentlichen</strong> steht dein Name an der Stimme und ist nach dem
            Schließen für die Mitglieder und im Export der Sitzungsleitung sichtbar. Dein Browser bekommt ein Cookie{' '}
            <code>assembly_…</code> (24 Stunden, siehe Punkt 9). Rechtsgrundlage ist die Durchführung der Versammlung
            (Art. 6 Abs. 1 lit. b DSGVO bzw. die Satzung, Art. 6 Abs. 1 lit. f DSGVO).
          </p>
          <p className="mt-2">
            <strong>Anwesenheit in der Sitzung:</strong> Die Sitzungsleitung (und wen sie dafür freigibt, etwa das
            Protokoll) sieht eine Anwesenheitsliste aus rsvp-app mit den <strong>Namen aller Zusagen</strong> und ob die
            Person gerade da ist, und kann dort ein- und auschecken. Ist es für die Sitzung eingeschaltet, kannst du
            dich auch selbst ein- und auschecken. Dabei schicken wir rsvp-app nur die Kennung und ob du kommst oder
            gehst; rsvp-app hält das wie beim Einlass-Scan mit Uhrzeit fest. Die Liste mit den Namen speichern wir
            nicht, sie wird bei jedem Aufruf frisch abgefragt.
          </p>
          <p className="mt-2">
            <strong>Tafel und Tagesordnung:</strong> Für Beamer und Gäste ohne Stimmrecht kann die Sitzungsleitung einen
            Link zu einer Tafel erzeugen. Sie zeigt ohne Anmeldung, was auch die Mitglieder sehen: Tagesordnung,
            Anwesende und Beschlussfähigkeit, laufende Abstimmungen (nur die Zahl der Stimmen), Ergebnisse nach dem
            Schließen - bei namentlichen Abstimmungen mit Namen - und die Rednerliste mit Namen. Die Tagesordnung holen
            wir aus der Zeitplan-Anwendung über deren öffentliche Ansicht; dabei werden keine Daten über dich übermittelt.
          </p>
          <p className="mt-2">
            <strong>Live-Ticker:</strong> Verknüpft die Sitzungsleitung die Sitzung mit einem Live-Ticker der
            Anwendung <em>Ticker</em>, melden wir ihm, wenn eine Abstimmung beginnt (Titel, geheim oder namentlich), ihr
            Ergebnis (Titel, Stimmen je Option als Summen, Zahl der Abstimmenden, Mehrheitsregel und ob angenommen) und
            wenn die Sitzung beschlussfähig wird oder es nicht mehr ist (Zahl der Anwesenden und der nötigen). Der Ticker
            veröffentlicht daraus Beiträge. <strong>Namen übermitteln wir dabei nie</strong>, auch nicht bei
            namentlichen Abstimmungen. Zeigt die Tafel eine Spalte mit dem Ticker, holen wir dessen neueste Beiträge
            über seine öffentliche Ansicht; dabei werden keine Daten über dich übermittelt.
          </p>
          <p className="mt-2">
            Geben die Veranstalter*innen es beim Termin in rsvp-app frei, übermitteln wir rsvp-app auf Anfrage die
            Ergebnisse der geschlossenen Abstimmungen der Sitzung für das Protokoll im Rückblick der Zeitplan-Anwendung
            (Titel, Zeitpunkt, Stimmen je Option, Zahl der Abstimmenden und Anwesenden, beschlussfähig) - bei
            namentlichen Abstimmungen mit den Namen, bei geheimen ohne. Der Zeitplan zeigt sie nur an und speichert sie
            nicht.
          </p>
          <p className="mt-2">
            Schließt sich eine solche Abstimmung, melden wir das Ergebnis (Titel der Abstimmung, Gewinner-Optionen,
            Stimmenzahl) an rsvp-app zurück. Personenbezogene Daten sind darin nicht enthalten.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">5. Verwaltungskonto (Anlegen und Verwalten von Abstimmungen, Live-Runden und Fragebögen)</h2>
          <p className="mt-2">Für ein Konto speichern wir:</p>
          <ul className="list-disc list-inside mt-2 space-y-1 text-sm">
            <li>E-Mail-Adresse, optional einen Namen, deine Rolle und den Zeitpunkt der Anlage,</li>
            <li>
              dein Passwort ausschließlich als <strong>Hash</strong> (scrypt) - niemals im Klartext. Konten, die nur über
              ein anderes Tool angemeldet werden (Punkt 6), haben gar kein Passwort bei uns,
            </li>
            <li>
              deine Anmelde-Sitzungen (nur ein Hash des Sitzungs-Tokens und das Ablaufdatum, 30 Tage) sowie
              Einmal-Links für Einladung, Passwort-Reset und erstes Passwort (ebenfalls nur als Hash, befristet),
            </li>
            <li>die Zuordnung deiner Abstimmungen, Live-Runden und Fragebögen zu deinem Konto und Freigaben, die du erteilt hast oder erhalten hast.</li>
            <li>
              Bilder, die du zu Fragen einer Live-Runde hochlädst. Dein Browser verkleinert sie vorher und entfernt
              dabei Metadaten wie den Aufnahmeort; gespeichert werden sie zusammen mit der Runde und nur denen
              gezeigt, die sie verwalten oder ihr beigetreten sind.
            </li>
          </ul>
          <p className="mt-2">
            Konten werden nicht öffentlich registriert, sondern von einer berechtigten Person eingeladen oder entstehen
            durch die Anmeldung mit einem Konto eines anderen Tools (Punkt 6).
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">6. Anmeldung mit dem Konto eines anderen Tools (optional)</h2>
          <p className="mt-2">
            Dieser Punkt betrifft Verwaltungskonten; zum Abstimmen mit einem Teilnehmendenkonto siehe
            Punkt 4. Ist dies vom Betreiber eingerichtet, kannst du dich hier mit einem Konto eines verbundenen Tools anmelden
            (z.B. rsvp-app), und umgekehrt kann man sich dort mit einem Konto von hier anmelden. Das geschieht{' '}
            <strong>nur, wenn du es aktiv anstößt</strong>, und nur zwischen Tools, die der Betreiber ausdrücklich
            freigegeben hat.
          </p>
          <p className="mt-2">
            Dabei übermittelt das Tool, bei dem du angemeldet bist, an das andere Tool eine kurz gültige (etwa eine
            Minute), digital signierte Bestätigung mit <strong>deiner Konto-Kennung, E-Mail-Adresse, ggf. deinem
            Namen und deiner Rolle</strong>. Dein Passwort und deine Sitzung werden nie übermittelt. Das empfangende
            Tool legt beim ersten Mal ggf. ein Konto (ohne Passwort) für dich an und merkt sich die Verknüpfung; du kannst
            sie unter &quot;Mein Konto&quot; jederzeit wieder entfernen. Dort kannst du dir auch einen Link zuschicken lassen,
            um ein eigenes Passwort festzulegen - dann kommst du auch ohne das andere Tool hinein.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">7. Schutz vor Missbrauch (Drosselung)</h2>
          <p className="mt-2">
            Um das Erraten von Passwörtern und Zugangscodes, das massenhafte Auslösen von Mails und das automatisierte
            Abstimmen mit immer neuen Kennungen zu verhindern, zählen wir fehlgeschlagene Anmeldeversuche,
            Passwort-Reset-Anfragen, angeforderte Bestätigungslinks, eingegebene Zugangscodes, erste Stimmabgaben in
            offenen Abstimmungen, eingegebene PINs und Beitritte bei Live-Runden sowie abgegebene Fragebögen; außerdem
            KI-Zusammenfassungen je Verwaltungskonto und Fragebogen und KI-Vorschläge für Quizfragen je Verwaltungskonto (ohne IP-Adresse). Dazu wird
            deine <strong>IP-Adresse</strong> (bei IPv6 zusätzlich ihr Netzanteil, das /64-Präfix) ausgelesen und zusammen mit der eingegebenen E-Mail-Adresse bzw. der
            Kennung der Abstimmung <strong>nur als nicht umkehrbarer Hash</strong> für ein kurzes Zeitfenster
            (15 Minuten, 1 Stunde, bei KI-Funktionen bis 24 Stunden) gespeichert; veraltete Zähler werden nach spätestens 24 Stunden entfernt. Mit
            deiner Stimme wird die IP-Adresse nicht verknüpft. Rechtsgrundlage ist unser
            berechtigtes Interesse an der Sicherheit der Anwendung (Art. 6 Abs. 1 lit. f DSGVO).
          </p>
          <p className="mt-2">
            <strong>Rechenaufgabe vor dem Absenden (Bot-Schutz):</strong> Bevor die Anfrage eines Bestätigungslinks für eine Abstimmung mit E-Mail-Adresse abgeschickt wird, löst dein
            Browser im Hintergrund eine kleine Rechenaufgabe, die unser Server stellt und prüft. Das hält automatisierte
            Massen-Anfragen ab. Dabei werden keine Cookies gesetzt, keine Dienste Dritter eingebunden und keine Daten über
            dich gespeichert; der Server merkt sich nur für höchstens 10 Minuten, welche Aufgabe schon gelöst wurde. Ohne
            JavaScript lassen sich diese Formulare deshalb nicht abschicken.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">8. E-Mails</h2>
          <p className="mt-2">
            Wir verschicken E-Mails nur für Kontofunktionen (die Einladung zu einem neuen Konto, den auf Wunsch
            angeforderten Passwort-Reset und - falls eingeschaltet - das Ergebnis einer eigenen Abstimmung beim
            Schließen bzw. bei Terminabstimmungen die Bitte, den Termin festzulegen), auf deine Anforderung hin den
            Bestätigungslink einer Abstimmung, wenn die Verwaltung einer Abstimmung das veranlasst, persönliche
            Stimmlinks an die von ihr eingetragenen Adressen und nach einer Terminabstimmung den festgelegten Termin an
            Abstimmende, deren Adresse wir kennen (Punkt 4). Werbung oder Newsletter gibt es nicht.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">9. Cookies</h2>
          <p className="mt-2">
            Wir setzen ausschließlich technisch notwendige Cookies ein (Art. 6 Abs. 1 lit. b/f DSGVO, § 25 Abs. 2 Nr. 2
            TDDDG) - eine Einwilligung ist dafür nicht erforderlich. Es gibt keine Tracking-, Analyse- oder
            Marketing-Cookies.
          </p>
          <ul className="list-disc list-inside mt-2 space-y-1 text-sm">
            <li><code>voter_token</code> - zufällige Kennung für deine Stimme bzw. deine Antworten auf einen Fragebogen mit &quot;einmal pro Gerät&quot; (1 Jahr)</li>
            <li><code>poll_email_…</code> - nur bei Abstimmungen mit E-Mail-Bestätigung: merkt sich deine bestätigte Adresse (30 Tage, nur für diese Abstimmung)</li>
            <li><code>poll_access_…</code> - nur bei Abstimmungen mit Zugangscode: merkt sich, dass du ihn eingegeben hast (30 Tage, nur für diese Abstimmung)</li>
            <li><code>live_…</code> - nur bei Live-Runden: deine zufällige Kennung in dieser Runde (12 Stunden)</li>
            <li><code>assembly_…</code> - nur bei Sitzungen (Versammlungen): deine zufällige Kennung als Mitglied dieser Sitzung (24 Stunden)</li>
            <li><code>__Host-session</code> - Anmeldung an deinem Konto (30 Tage)</li>
            <li><code>__Host-participant</code> - nur bei Abstimmung mit deinem Teilnehmendenkonto: deine Anmeldung zum Abstimmen (24 Stunden)</li>
            <li><code>__Host-suite-state</code> - nur während der Anmeldung über ein anderes Tool (10 Minuten)</li>
            <li><code>invite_link</code> - nur kurz (2 Minuten), wenn ein Konto einen Einladungslink zum Weitergeben angezeigt bekommt</li>
          </ul>
          <p className="mt-2">
            <strong>Ton bei Live-Runden:</strong> Schaltet jemand auf der Leinwand oder dem Bildschirm den Ton ein oder
            aus, merkt sich der Browser dort diese Einstellung (lokaler Speicher, <code>live-ton</code>). Sie enthält
            keine Angaben zu Personen und wird nicht an uns übertragen.
          </p>
          <p className="mt-2">
            <strong>Installation als App:</strong> Die Anwendung lässt sich auf dem Gerät als App installieren. Dafür
            registriert dein Browser einen Service Worker. Er speichert ausschließlich eine statische Seite
            (&quot;Du bist offline&quot;) zwischen - keine deiner Abstimmungen, keine Konto- oder Verwaltungsseiten und
            keine personenbezogenen Daten.
          </p>
          <p className="mt-2">
            <strong>Push-Mitteilungen (nur mit Konto, freiwillig):</strong> Schaltest du unter &quot;Mein Konto&quot;
            Mitteilungen auf einem Gerät ein, speichern wir das Push-Abo deines Browsers (eine Adresse beim Push-Dienst
            des Browser-Herstellers und zwei Schlüssel) verknüpft mit deinem Konto und deiner aktuellen Anmeldung.
            Meldest du dich ab, läuft die Anmeldung ab oder schaltest du Mitteilungen aus, wird das Abo gelöscht.
            Mitteilungen werden über den Push-Dienst deines Browsers zugestellt (z.B. Google, Mozilla oder Apple, ggf.
            auch außerhalb der EU). Ihr Inhalt ist Ende-zu-Ende verschlüsselt - der Push-Dienst sieht nur, dass eine
            Nachricht an dein Gerät geht, nicht was darin steht. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs.
            1 lit. a DSGVO), die du jederzeit durch Ausschalten widerrufen kannst.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">10. Empfänger und Auftragsverarbeiter</h2>
          <p className="mt-2">
            <strong>E-Mail-Versand:</strong> Einladungs-, Passwort-Reset-, Bestätigungs-, Stimmlink-, Ergebnis- und Termin-Mails versenden wir über den
            E-Mail-Server <code>{smtpHost}</code>. Mit dem Betreiber dieses Servers besteht, soweit es sich um einen
            externen Anbieter handelt, ein Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO.
          </p>
          <p className="mt-2">
            <strong>Push-Dienste:</strong> Nur wenn du Mitteilungen einschaltest, geht eine verschlüsselte Nachricht an
            den Push-Dienst deines Browser-Herstellers (siehe Punkt 9). Welcher das ist, bestimmt dein Browser.
          </p>
          <p className="mt-2">
            <strong>Verbundene Tools:</strong> Die in Punkt 4 und 6 beschriebene Übermittlung (in beide Richtungen, auch
            der Empfang deines Namens und einer Kennung beim Abstimmen mit Teilnehmendenkonto - von Konto oder rsvp-app -
            oder beim Beitritt zu einer Sitzung - von rsvp-app) erfolgt nur
            zwischen Tools, die der Betreiber selbst betreibt und freigegeben hat.
          </p>
          <p className="mt-2">
            <strong>OpenAI (KI-Zusammenfassung, nur wenn eingeschaltet):</strong> Freitext-Antworten für die
            KI-Zusammenfassung (Punkt 3) verarbeitet OpenAI Ireland Ltd. (1st Floor, The Liffey Trust Centre, 117–126
            Sheriff Street Upper, Dublin 1, D01 YC43, Irland) als Auftragsverarbeiter nach Art. 28 DSGVO (Data Processing
            Addendum von OpenAI). Die Verarbeitung kann auch bei OpenAI, L.L.C. in den USA stattfinden; dafür gelten die
            Standardvertragsklauseln der EU-Kommission (Art. 46 Abs. 2 lit. c DSGVO). Mehr unter{' '}
            <a href="https://openai.com/policies/data-processing-addendum/" className="underline">openai.com/policies/data-processing-addendum</a>.
            Lässt sich die Verwaltung Quizfragen für eine Live-Runde vorschlagen, gehen nur das eingegebene Thema, die
            Anzahl und die Schwierigkeit an OpenAI - keine Angaben zu Teilnehmenden.
          </p>
          <p className="mt-2">
            <strong>Hosting:</strong> Diese Anwendung wird auf einem vom Verantwortlichen selbst betriebenen und
            administrierten Server gehostet. Die Daten liegen nur dort; einen externen Hosting-Anbieter gibt es nicht.
          </p>
          <p className="mt-2">
            <strong>Cloudflare (Erreichbarkeit und Schutz):</strong> Der Server ist nicht direkt aus dem Internet erreichbar.
            Alle Aufrufe dieser Anwendung laufen verschlüsselt über das Netz der Cloudflare, Inc. (101 Townsend St., San
            Francisco, CA 94107, USA), das die Verbindung zum Server herstellt (Cloudflare Tunnel) und ihn vor Angriffen und
            Überlastung schützt. Dabei verarbeitet Cloudflare technisch zwangsläufig alles, was beim Aufruf übertragen wird
            - IP-Adresse, Browserangaben, Cookies und die Inhalte von Seiten und Formularen - und führt dazu Protokolle;
            öffentliche Dateien wie Bilder und Skripte können bei Cloudflare zwischengespeichert werden. Cloudflare handelt
            als Auftragsverarbeiter (Art. 28 DSGVO) nach dem Auftragsverarbeitungsvertrag, der Teil der
            Nutzungsbedingungen von Cloudflare ist. Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren und
            zuverlässigen Betrieb (Art. 6 Abs. 1 lit. f DSGVO). Cloudflare ist nach dem EU-US Data Privacy Framework
            zertifiziert (Angemessenheitsbeschluss, Art. 45 DSGVO); zusätzlich gelten die Standardvertragsklauseln der
            EU-Kommission. Mehr unter{' '}
            <a href="https://www.cloudflare.com/de-de/privacypolicy/" className="underline">cloudflare.com/privacypolicy</a>.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">11. Speicherdauer</h2>
          <p className="mt-2">
            Abstimmungen samt Optionen, Stimmen, Stimmlinks, bestätigten Adressen und Freigaben werden spätestens{' '}
            <strong>18 Monate, nachdem sie zu Ende gegangen sind</strong>, automatisch vollständig gelöscht
            (maßgeblich ist der Zeitpunkt des Schließens; eine nie geschlossene Abstimmung ohne Frist zählt ab ihrer
            Anlage). Die Ersteller:in kann sie jederzeit früher selbst löschen.
          </p>
          <p className="mt-2">
            Mit einem Teilnehmendenkonto gespeicherte Angaben (Name, Kennung) löschen wir automatisch, wenn
            du dich <strong>2 Jahre</strong> lang nicht mehr darüber angemeldet hast; deine Stimmen bleiben dann ohne
            Namen gezählt. Live-Runden samt Spitznamen, Antworten, Punkten und Bildern werden ebenfalls spätestens <strong>18 Monate nach
            ihrem Ende</strong> (ohne Ende: nach der letzten Änderung) gelöscht. Wer die Runde verwaltet, kann sie
            jederzeit früher löschen oder &quot;neu starten&quot; - dann sind Spitznamen und Antworten sofort weg.
            Fragebögen samt allen Antworten werden spätestens <strong>18 Monate nach ihrem Ende</strong> gelöscht
            (maßgeblich ist das Schließen, sonst das Enddatum, sonst die letzte Änderung am Fragebogen); wer ihn
            verwaltet, kann Antworten oder den ganzen Fragebogen jederzeit früher löschen.
            Sitzungen (Versammlungen) samt Mitgliedern, Rednerliste und ihren Abstimmungen werden spätestens{' '}
            <strong>18 Monate nach ihrem Ende</strong> (ohne Ende: nach dem Anlegen) gelöscht; löst die Sitzungsleitung die
            Verknüpfung mit rsvp-app, sind die Mitglieder sofort weg.
          </p>
          <p className="mt-2">
            Ein Konto wird automatisch gelöscht, wenn du dich <strong>2 Jahre</strong> lang nicht mehr angemeldet
            hast und dir keine Abstimmung, Live-Runde oder kein Fragebogen mehr gehört - inklusive Sitzungen, Verknüpfungen zu anderen Tools und
            Freigaben. Konten mit Admin-Rolle sind von dieser automatischen Löschung ausgenommen. Unabhängig davon kannst
            du jederzeit unter der oben genannten Adresse um frühere Löschung deines Kontos bitten; seine Abstimmungen, Live-Runden und Fragebögen
            gehen dann an einen Administrator über, damit die Stimmen anderer Personen nicht stillschweigend ohne
            Besitzer bleiben.
          </p>
          <p className="mt-2">
            Sitzungen laufen nach 30 Tagen ab, Anmeldungen mit einem Teilnehmendenkonto nach 24 Stunden,
            Einladungs- und Reset-Links nach 7 Tagen bzw. 1 Stunde; sie werden dann entfernt. Drossel-Zähler siehe Punkt 7.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">12. Deine Rechte</h2>
          <p className="mt-2">
            Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16 DSGVO), Löschung (Art. 17 DSGVO),
            Einschränkung der Verarbeitung (Art. 18 DSGVO), Datenübertragbarkeit (Art. 20 DSGVO) und Widerspruch (Art.
            21 DSGVO). Bitte kontaktiere uns dafür über die oben genannte Adresse. Dein Passwort kannst du jederzeit
            unter &quot;Konto&quot; selbst ändern.
          </p>
          <p className="mt-2">
            Unabhängig davon hast du das Recht, dich bei einer Datenschutz-Aufsichtsbehörde zu beschweren, wenn du der
            Ansicht bist, dass die Verarbeitung deiner Daten gegen die DSGVO verstößt.
          </p>
        </div>

        <div>
          <h2 className="font-semibold text-lg">13. Datensicherheit</h2>
          <p className="mt-2">
            Die Übertragung erfolgt verschlüsselt (TLS/HTTPS). Anmelde-Cookies sind <code>httpOnly</code> gesetzt und
            damit per JavaScript nicht auslesbar. Passwörter, Sitzungs-Tokens und Einmal-Links werden nur als Hash
            gespeichert, sodass eine Kopie der Datenbank allein keinen Zugang zu Konten ermöglicht.
          </p>
        </div>

        <div className="pt-6 border-t">
          <Link href="/" className="font-medium text-blue-700 dark:text-blue-300 hover:underline">
            &larr; Zurück zur Startseite
          </Link>
        </div>
      </div>
    </main>
  )
}
