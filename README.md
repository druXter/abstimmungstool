# Abstimmungstool

Ein schlankes, eigenständiges Tool für anonyme Gruppen-Abstimmungen mit beliebig
vielen Optionen (z.B. "Wohin gehen wir am Mittwoch?" mit 25 Restaurant-Vorschlägen).
**Zum Abstimmen braucht niemand ein Konto** - ein Konto braucht nur, wer Abstimmungen
anlegt und verwaltet (siehe "Konten" unten).

## Funktionen

* **Darkmode:** folgt der Systemeinstellung des Geräts (wie rsvp-app), nur am Bildschirm (`@custom-variant dark` in
  `app/globals.css`, Ausdrucke bleiben hell). Leinwand und Spieleransicht der Live-Runden sind unabhängig davon immer
  dunkel. Neue Oberflächen bekommen zu jeder hellen Farbklasse ihr `dark:`-Gegenstück: `bg-white` → `dark:bg-gray-800`,
  `bg-gray-50` → `dark:bg-gray-900`, `text-gray-900` → `dark:text-gray-100`, `text-gray-600` → `dark:text-gray-400`,
  `border-gray-300` → `dark:border-gray-600`, `bg-X-50` → `dark:bg-X-950/50`, `text-X-700` → `dark:text-X-300`.
* **Übersichtliche Verwaltung** (wie in rsvp-app, `docs/KONZEPT-OBERFLAECHE.md`): Kopfzeile mit Konto-Menü,
  Übersicht "Abstimmungen" mit dem, was zu tun ist, zuerst; pro Abstimmung eine Seite mit Reitern Übersicht
  (Kennzahlen, Ergebnis, Link zum Teilen), Stimmlinks und Einstellungen (einklappbare Abschnitte, Speichern-Leiste).
  Bausteine aus `suite-kit/ui` wie in allen Tools der Suite (Regeln: `docs/DESIGN.md` in suite-kit).
* **Abstimmung anlegen (mit Konto):** kurz - Titel, optionale Beschreibung, optionales automatisches
  Schließungsdatum, 2-25 Optionen und eine Vorlage (Schnelle Umfrage, Terminfindung, Geheime Wahl, Ideen sammeln,
  `app/lib/poll-presets.ts`); alles Weitere danach unter "Einstellungen". Das Abstimmen selbst bleibt für jeden mit
  einem Link offen.
* **Abstimmungsarten** (`Poll.pollType`) - siehe "Abstimmungsarten" unten: Auswahl
  (Standard), Ja/Vielleicht/Nein (Doodle-Stil), Rangfolge (Borda) und Punkte verteilen.
* **Einzel- oder Mehrfachauswahl (pro Abstimmung einzeln gewählt):** Standardmäßig
  eine Option pro Stimme (Radiobuttons); mit `allowMultipleChoices` können mehrere
  Optionen gleichzeitig gewählt werden (Checkboxen) - z.B. "welche Restaurants
  wären für dich alle okay?". Ändert nichts an der Identitätslogik, siehe unten.
* **Wer darf abstimmen? (pro Abstimmung, `Poll.voterIdentity`)** - siehe
  "Identität der Abstimmenden" unten:
  * **Offen für alle (Standard, `COOKIE`):** Identifikation über ein zufälliges
    Browser-Cookie (`voter_token`), kein Konto. Die eigene Auswahl kann jederzeit
    geändert werden, solange die Abstimmung offen ist.
  * **Persönliche Stimmlinks (`LINK`):** Pro Person ein eigener Link, Beteiligungsübersicht,
    optional geheime Wahl - siehe "Persönliche Stimmlinks" unten.
  * **Mit bestätigter E-Mail-Adresse (`EMAIL`):** Adresse eingeben, per Link bestätigen,
    abstimmen; optional nur bestimmte Adressen/Domains - siehe "Abstimmen mit bestätigter
    E-Mail-Adresse" unten. Nur wählbar, wenn `SMTP_HOST` gesetzt ist.
  * **Nur mit Konto (`ACCOUNT`):** Eine Stimme pro Person, geräteübergreifend - mit einem
    Teilnehmendenkonto aus Konto oder rsvp-app (sofern eingerichtet) oder einem Konto dieses Tools, siehe
    "Abstimmen mit Konto" unten.
  * **Nur über rsvp-app (`RSVP`):** Statt des Cookies wird eine über `rsvp-app`
    verifizierte E-Mail als Identität genutzt - siehe "Verifizierte Abstimmungen"
    unten. Verhindert Mehrfachabstimmen auch über verschiedene Geräte/Browser hinweg.
  * Lässt sich mit der Mehrfachauswahl kombinieren.
* **Hürden ohne starke Identität (optional, pro Abstimmung)** - siehe "Hürden" unten:
  Pflicht-Namensfeld im Cookie-Modus, Höchstzahl an Teilnehmenden, Zugangscode. Neue
  Cookie-Identitäten werden außerdem pro IP und Abstimmung gedrosselt.
* **Terminabstimmungen** (`Poll.optionKind`: Freitext, Tage oder Termine mit Uhrzeit):
  Kalender-Eingabe statt Freitext, Optionen chronologisch sortiert. Jede Option trägt dann
  `startsAt`, das Label wird daraus formatiert ("Mi., 07.10.2026, 19:00 Uhr",
  `app/lib/date-options.ts`) - Ergebnis, CSV, Mail und rsvp-app zeigen einfach das Label.
  Eingabe und Anzeige in der Zeitzone des Servers (`TZ`), wie das Schließdatum. Die Art steht
  nach dem Anlegen fest.
* **Optionen von Teilnehmenden** (`Poll.allowVoterOptions`, optional): Wer abstimmen darf,
  kann Optionen vorschlagen (gedrosselt: 10 pro IP, Abstimmung und Stunde; wer vorschlägt,
  wird nicht gespeichert). Mit `voterOptionsNeedApproval` (beim Anlegen vorausgewählt)
  erscheinen Vorschläge erst nach Freigabe auf der Verwaltungsseite. Offene Vorschläge
  (`PollOption.approved = false`) zählen nirgends als Option - weder beim Abstimmen noch in
  Ergebnis, Export oder beim Bearbeiten.
* **Grenzen bei Mehrfachauswahl** (`Poll.minChoices`/`maxChoices`, optional): "wähle 1 bis
  3". Ohne JavaScript kann die Seite das nicht erzwingen - `castVote` prüft und lehnt mit
  Hinweis ab. Gelöschte Optionen machen ein Minimum nie unerfüllbar (`choiceLimits` in
  `app/lib/results.ts`).
* **Sichtbarkeit des Ergebnisses** (`Poll.resultsVisibility`): immer live (Standard), erst
  nach der eigenen Stimme, erst nach dem Ende oder nie öffentlich (nur Verwaltung). Solange
  es verborgen ist, zeigt die Seite nur die Zahl der Teilnehmenden. Bei "nur Verwaltung"
  geht das Ergebnis auch nicht an rsvp-app (dort stünde es öffentlich).
* **Live-Ergebnis:** Stimmenanzahl und Prozentanteil pro Option, in Echtzeit. Der
  Prozentwert bezieht sich auf die Anzahl abstimmender PERSONEN, nicht auf die
  Summe aller Options-Stimmen - bei Mehrfachauswahl kann die Summe der Prozentwerte
  daher über 100% liegen, das ist beabsichtigt (siehe `app/[pollId]/poll-results.tsx`).
* **Verwalten mit Konto:** Unter "Abstimmungen" (`/meine-abstimmungen`) stehen
  eigene und mit einem geteilte Abstimmungen und Live-Runden. Einstellungen (Titel/Beschreibung/Optionen/
  alles Weitere), vorzeitig Schließen, Löschen und Teilen - siehe "Konten".
* **Gemeinsam moderieren:** Eine Abstimmung lässt sich mit anderen Konten teilen; diese
  können sie bearbeiten und schließen.
* **Live-Runden wie bei Kahoot** - siehe "Live-Runden" unten: mehrere Fragen, die die Verwaltung
  Frage für Frage auf einer Leinwand vorführt; alle antworten gleichzeitig auf dem Handy (PIN +
  Spitzname, kein Konto), optional als Quiz mit Punkten, Rangliste und Siegertreppchen, mit Musik und Tönen oder in
  Teams (ein Handy pro Team) oder als Minigolf ("Wer hat schon mal …?": anonym Ja oder Nein und schätzen, wie viele Ja sagen; Teilnehmende können dort eigene Fragen vorschlagen). Fragen lassen sich aus Text übernehmen oder von einer KI vorschlagen, Runden duplizieren.
* **Fragebögen** - siehe "Fragebögen" unten: mehrere Fragen mit Einfach-/Mehrfachauswahl, Freitext und
  linearer Skala zum Ausfüllen ohne Konto, anonym oder einmal pro Gerät, per Link oder **eingebettet per
  iFrame** in andere Apps (z.B. Feedback in der Campus-App). Optional fasst eine KI (OpenAI) die Freitext-Antworten
  zu Themen zusammen.
* **Sitzungen (Versammlungen)** - siehe "Sitzungen" unten: viele kurze Abstimmungen hintereinander für
  Mitgliederversammlung, Fachschaft oder StuPa, Mitglieder über einen Termin in rsvp-app, auf Wunsch nur
  Anwesende (Check-in), geheim oder namentlich, Beschlussfähigkeit live und Rednerliste - jede Funktion einzeln.
* **Komfort in der Verwaltung:** CSV-Export, QR-Code zum Abstimmungslink,
  Duplizieren als Vorlage für wiederkehrende Runden, Ergebnis-Mail beim Schließen und eine
  optionale Mindestbeteiligung (Quorum) - siehe "Verwaltung & Komfort" unten.

## Abstimmungsarten

`Poll.pollType` legt fest, was eine Stimmabgabe ist; `Vote.value` speichert die Angabe pro
Option. Eingabe: `parseBallot` in `app/lib/poll-types.ts` (Formularfelder:
`app/[pollId]/ballot-inputs.tsx`), Auswertung: `evaluate` in `app/lib/results.ts`.

| Art | Eingabe | `Vote.value` | Gewinner |
| --- | --- | --- | --- |
| `CHOICE` | eine oder mehrere Optionen (Mehrfachauswahl, min/max) | 1 | meiste Stimmen |
| `YES_MAYBE_NO` | pro Option Ja / Vielleicht / Nein | 2 / 1 / 0 | höchste Wertung 2 x Ja + Vielleicht |
| `RANKING` | Platz je Option (Auswahlfeld, ohne JS bedienbar) | Platz, 1 = Favorit | Borda: Platz p von n Optionen bringt n - p Punkte |
| `POINTS` | Punkte je Option, höchstens `Poll.pointsBudget` (Standard 10) | Punkte | meiste Punkte |

* Bei Ja/Vielleicht/Nein wird auch "Nein" gespeichert, damit sichtbar ist, wer geantwortet
  hat. Nicht beantwortete Optionen bleiben leer.
* Rangfolge: Lücken werden geschlossen (Plätze 1 und 3 zählen als 1 und 2), doppelte Plätze
  lehnt `castVote` mit Hinweis ab. Nicht eingeordnete Optionen bekommen keine Punkte. `n` ist
  die Zahl der Optionen bei der Auswertung - kommen später Optionen dazu, steigen alle Punkte,
  die Reihenfolge bleibt. (Instant-Runoff wäre die Alternative; Borda ist leichter zu
  erklären und belohnt Kompromiss-Optionen.)
* Punkte: Ein überzogenes Budget lehnt `castVote` mit Hinweis ab (ohne JS kann die Seite die
  Summe nicht prüfen).
* **Art und Punktebudget sind gesperrt, sobald abgestimmt wurde** - `Vote.value` bedeutet je
  Art etwas anderes.
* Ergebnis, CSV-Export (Spalten je Art, bei Namen zusätzlich die Angabe wie "ja" oder
  "Platz 2") und Ergebnis-Mail zeigen die passende Wertung. An rsvp-app geht als `votes` die
  Wertung (score) mit `unit: "points"`, dort steht dann "Punkte".

## Identität der Abstimmenden

Pro Abstimmung legt `Poll.voterIdentity` fest, woran eine Stimme einer Person zugeordnet
wird. Die Auflösung passiert an genau einer Stelle (`resolveVoter` in
`app/lib/voter-identity.ts`), die Abstimmungsseite und `castVote` gehen beide darüber.

| Modus | Identität | Stand |
| --- | --- | --- |
| `COOKIE` | zufälliges Browser-Cookie (Standard) | umgesetzt |
| `RSVP` | von rsvp-app bestätigte E-Mail, nur Zusagende | umgesetzt |
| `LINK` | persönlicher Stimmlink, optional geheime Wahl | umgesetzt |
| `EMAIL` | per Mail bestätigte Adresse, optional Adress-/Domainliste | umgesetzt (braucht `SMTP_HOST`) |
| `ACCOUNT` | Konto dieses Tools (auch per Verbund angelegt) | umgesetzt |

* Jede Stimme speichert `identityKind`, einen `voterKey` mit der Art als Präfix
  (`cookie:…`, `rsvp:…` - Schlüssel verschiedener Arten können so nie kollidieren) und
  ggf. einen `voterName` für die namentliche Anzeige. Eindeutig ist
  `(pollId, voterKey, optionId)`.
* **Fail-closed:** Fehlt die geforderte Identität, kann nicht abgestimmt werden - es
  gibt nie einen Rückfall auf das Cookie.
* **Der Modus ist gesperrt, sobald jemand abgestimmt hat** (Einstellungen und
  `updatePoll`) - sonst stünden Stimmen verschiedener Arten nebeneinander, und die
  bisherigen könnte niemand mehr ändern.

## Hürden (Zugangscode, Höchstzahl, Name, Drosselung)

Ergänzungen, die mit jedem Modus (bzw. im Cookie-Modus) funktionieren, aber **keine
Identität ersetzen** - die Oberfläche sagt das jeweils beim Einstellen:

* **Zugangscode** (`Poll.accessCode`, `app/lib/access-code.ts`): Ohne Code zeigt die
  Abstimmungsseite nichts - weder Titel noch Optionen noch Ergebnis -, und `castVote` lehnt
  ab. Wer ihn eingibt, bekommt ein Cookie `poll_access_<pollId>` (nur für den Pfad dieser
  Abstimmung, 30 Tage) mit einem HMAC über Abstimmung und Code, Schlüssel ist ein zufälliger Wert je
  Abstimmung (`Poll.accessCookieKey`, entsteht beim ersten richtigen Code, nur in der Datenbank). Ein
  geänderter Code macht alte Cookies wertlos. Ohne geheimen Schlüssel ließe sich das Cookie aus der
  öffentlichen Abstimmungs-ID und einem geratenen Code selbst berechnen - Raten ginge dann an der
  Drosselung vorbei (bis 24.10.2026 so; seitdem einmal neu eingeben). Groß-/Kleinschreibung zählt nicht. Eingaben sind pro IP und Abstimmung
  gedrosselt (10 in 15 Minuten). Der Code liegt im Klartext in der Datenbank, weil die
  Verwaltungsseite ihn zum Weitergeben anzeigt (dort auch ein Link mit `?code=`, der das Feld
  nur vorausfüllt). **Verhindert keine Mehrfachabstimmung** - alle kennen denselben Code.
* **Höchstzahl an Teilnehmenden** (`Poll.maxVoters`): Neue Personen werden abgewiesen, sobald
  so viele verschiedene `voterKey`s abgestimmt haben; wer drin ist, kann weiter ändern. Die
  Prüfung läuft in derselben Transaktion wie das Speichern der Stimme.
* **Pflicht-Namensfeld** (`Poll.requireVoterName`, nur Modus `COOKIE`): Der Name landet in
  `Vote.voterName` und wird nicht geprüft. Zusammen mit `showVoterNames` sieht die Gruppe, wer
  wofür gestimmt hat (soziale Kontrolle).
* **Drosselung neuer Cookie-Identitäten** (`newVoterRule` in `app/lib/throttle.ts`): höchstens
  30 **erste** Stimmabgaben pro IP und Abstimmung und Stunde - großzügig, weil sich viele
  Menschen hinter einem NAT eine Adresse teilen. Das Ändern der eigenen Auswahl zählt nicht.
  Ohne erkennbare IP (kein Proxy-Header) wird nicht gedrosselt, sonst teilten sich alle einen
  Zähler; wer den Proxy umgehen kann, könnte den Header ohnehin selbst setzen.
* **Bot-Schutz beim Bestätigungslink** (Modus `EMAIL`): Das Formular, das einen Link an eine beliebige Adresse
  schickt, verlangt zusätzlich eine gelöste Rechenaufgabe (`ProofOfWork` aus `suite-kit/ui`, Prüfung mit `powError`,
  Aufgaben unter `/api/suite/pow`; Hinweis `mail-pruefung`). Es braucht deshalb JavaScript. Abstimmen, Vorschläge
  und Fragebögen bleiben bewusst ohne: Sie lösen keine Mails an fremde Adressen aus und sind gedrosselt, Fragebögen
  zusätzlich mit Einmal-Token und Lockfeld geschützt.

Abgewiesene Stimmen (Höchstzahl, Drosselung) melden sich per Hinweis auf der Seite
(`?hinweis=…`, feste Texte in `app/[pollId]/page.tsx`).

## Persönliche Stimmlinks (Modus `LINK`)

* **Ausstellen** im Reiter "Stimmlinks" der Verwaltung (Owner, Admin, Moderator:innen mit Freigabe): eine
  Namensliste - eine Person pro Zeile, optional mit E-Mail (`Anna`, `Ben <ben@…>`,
  `Cem; cem@…`) - oder nur eine Anzahl (`Link 1`, `Link 2`, …). Höchstens 200 auf einmal,
  500 pro Abstimmung. Jeder Link ist `/[pollId]?k=<token>`.
* **Nur der SHA-256-Hash** des Tokens liegt in der Datenbank (`VoterLink.tokenHash`, wie
  Sitzungen und Einladungen). Deshalb zeigt die Seite frisch ausgestellte Links **nur einmal**
  an (Ergebnis der Server Action per `useActionState`, nirgends gespeichert) - danach geht nur
  noch **neu ausstellen**: neuer Token, der alte wird ungültig, die Stimme bleibt.
* **Verteilen** per Kopieren (einzeln oder alle als Text), QR-Code (im Browser erzeugt, der
  Link geht an keinen weiteren Dienst) oder - bei gesetztem `SMTP_HOST` - direkt per Mail an
  die eingetragenen Adressen.
* **Widerrufen** entfernt den Link samt seiner Stimme. Nach dem Ende der Abstimmung nicht mehr
  für Links mit Stimme (das Ergebnis soll sich nicht nachträglich ändern).
* **Beteiligung:** "7 von 12 haben abgestimmt" und wer fehlt (`VoterLink.hasVoted`).
* Normalfall: `voterKey = link:<VoterLink.id>`, `voterName` = Name aus der Liste - die
  Verwaltung sieht, wer was gewählt hat.
* **Geheime Wahl** (`Poll.secretBallot`, "nur Teilnahme speichern"): Die Stimme hängt an
  `link:` + SHA-256("ballot" + Token) - eine andere Ableitung als `tokenHash`, aus der
  Datenbank also nicht berechenbar. Am Link steht nur `hasVoted` (ein Boolean ohne
  Zeitpunkt), die Stimme bekommt keine zeitlich sortierbare cuid und keinen echten
  Zeitstempel (`createdAt` = 1970), damit sie sich nicht über Zeitpunkte zuordnen lässt.
  Folgen: Nach einer Neuausstellung kann eine schon abgegebene Stimme nicht mehr geändert
  werden (sie zählt aber, ein zweites Abstimmen ist gesperrt), und Links mit Stimme lassen
  sich nicht widerrufen. **Kein Zwischenstand** bis zum Ende (`tallySealed` in `app/lib/results.ts`): Verwaltungsseite,
  CSV-Export und öffentliche Seite zeigen bis dahin nur, wie viele abgestimmt haben - unabhängig von der eingestellten
  Sichtbarkeit. Sonst ließe sich neben der Beteiligung je Link nach jeder einzelnen Stimme ablesen, welche Option
  dazugekommen ist. **Ehrliche Grenzen:** Wer die Links verteilt, kennt die Tokens und
  könnte damit nachsehen, wie eine Person gestimmt hat. Wer Datenbank **und**
  Server-/Proxy-Logs (Zeitpunkte der Aufrufe mit `?k=`) hat, könnte Zeitpunkte abgleichen. Und SQLite legt Zeilen in
  der Reihenfolge ab, in der sie entstehen - wer die Datenbankdatei (oder mehrere Sicherungen während einer Wahl)
  hat, sieht die Reihenfolge der Stimmen.
* Gesperrt wie der Modus selbst, sobald abgestimmt wurde.

## Abstimmen mit bestätigter E-Mail-Adresse (Modus `EMAIL`)

* Nur wählbar mit Mailversand (`SMTP_HOST`), sonst käme nie ein Link an.
* **Ablauf** (`app/lib/email-voters.ts`): Adresse auf der Abstimmungsseite eingeben
  (`normalizeEmail`) → Einmal-Link per Mail (24 Stunden gültig, in der Datenbank nur als
  SHA-256-Hash, `EmailVoter.tokenHash`) → auf `/[pollId]/bestaetigen` **per Knopfdruck**
  bestätigen → der Browser bekommt ein Cookie `poll_email_<pollId>` (nur für den Pfad dieser
  Abstimmung, 30 Tage, in der Datenbank als Hash in `sessionHash`).
* Der bloße Aufruf des Links bestätigt bewusst nichts: Mail-Scanner (z.B. Outlook SafeLinks)
  öffnen Links vorab und würden einen Einmal-Link sonst verbrauchen.
* `voterKey = email:<Adresse>` - dieselbe Adresse auf einem anderen Gerät ist dieselbe
  Person (dort einfach erneut bestätigen). "Andere Adresse verwenden" vergisst die
  Bestätigung in diesem Browser; die Stimme bleibt der alten Adresse zugeordnet.
* **Adress-/Domainliste** (`Poll.allowedEmails`, optional): eine Angabe pro Zeile,
  `@verein.de` für eine ganze Domain, sonst einzelne Adressen. Geprüft beim Anfordern und
  beim Abstimmen - wer nachträglich von der Liste fliegt, kann nicht mehr abstimmen (bereits
  abgegebene Stimmen bleiben).
* **Mailschleuder-Schutz** (`voteEmailRules` in `app/lib/throttle.ts`): höchstens 3 Links pro
  Adresse und Abstimmung und 20 pro IP, jeweils pro Stunde.
* **Grenze:** Wer mehrere Adressen hat, kann mehrfach abstimmen - dagegen hilft nur eine feste
  Adressliste. Nie bestätigte Anfragen löscht der Cleanup-Cron nach Ablauf des Links.

## Abstimmen mit Konto (Modus `ACCOUNT`)

* Abstimmen können **Teilnehmendenkonten aus rsvp-app** (sofern eingerichtet, siehe unten - der Weg
  für Gäste, sie brauchen hier kein Konto) und jedes Konto dieses Tools - lokal eingeladen oder beim
  ersten Verbund-Login entstanden (siehe "Konten-Verbund"). Ohne Anmeldung zeigt die Seite einen
  Hinweis mit beiden Wegen; die Anmeldung führt danach auf die Abstimmung zurück. Die Erklärung beim
  Anlegen (`accountText` in `app/erstellen/poll-settings-fields.tsx`) richtet sich danach, ob
  Teilnehmendenkonten angenommen werden.
* `voterKey = account:<User.id>` - nie die E-Mail, die sich ändern lässt. Als Name wird der
  Kontoname gespeichert, sonst die E-Mail (bei jeder Änderung der Auswahl aktualisiert).
* Ohne Teilnehmendenkonten aus dem Verbund bekommt, wer nur abstimmen soll, ein Konto mit der Rolle
  **Moderator**: Ohne Freigabe kann es nichts verwalten.
* **Wird ein Konto gelöscht** (von Hand oder per Löschfrist), bleiben seine Stimmen gezählt
  - sonst änderten sich Ergebnisse rückwirkend -, verlieren aber den Namen.

### Teilnehmendenkonten aus dem Verbund

Gäste mit einem Teilnehmendenkonto im Tool Konto oder in rsvp-app ("Mein Konto") können im Modus `ACCOUNT` abstimmen,
ohne dass hier ein Konto entsteht (suite-kit v0.2.0, Teilnehmenden-Bestätigung; `app/lib/participant.ts`).

* **Einschalten** an zwei Stellen in der Env: beim Anbieter (Konto oder rsvp-app) dieses Tool in
  `SUITE_PARTICIPANT_APPS`, hier bei seinem Eintrag in `SUITE_IDPS` `"participants": true`. Konto bekommt außerdem
  `"staff": false` - es gilt dann nur zum Abstimmen, nie als Anmeldung oder Verknüpfung für Verwaltungskonten.
  Sollen auch Verwaltungskonten über Konto gehen, stattdessen `"autoProvision": false, "mapAdminRole": false` (nur wer hier
  schon ein Konto hat und es verknüpft hat, kommt hinein). Dann zeigt eine Abstimmung im Modus `ACCOUNT` ohne
  Anmeldung zusätzlich "Mit deinem Konto bei … abstimmen".
* **Nur einen Anbieter zugleich:** Wer bei zweien ein Konto hat, hätte zwei Kennungen und damit zwei Stimmen. Der
  Wechsel von rsvp-app zu Konto geht deshalb in einem Schritt: `participants` umtragen und in `Participant` die Spalte
  `issuer` umschreiben (die Kennung bleibt gleich, die Stimmen hängen an `Participant.id`).
* **Ablauf:** `/api/suite/login?mode=participant` → Anbieter (`kind=participant`): Gast-Login, beim ersten Mal
  eine Zustimmungsseite, die sagt, was übertragen wird → zurück zur Abstimmung. Übertragen werden nur der
  **Name** und eine **paarweise Kennung** (nur dieses Tool bekommt sie, keine E-Mail). Er bestätigt nur
  bestätigte Konten.
* **Strikt getrennt von Verwaltungskonten:** eigene Tabellen `Participant`/`ParticipantSession`, eigenes Cookie
  `__Host-participant`. Eine solche Anmeldung kann keine Verwaltungsseite öffnen und legt nie ein `User` an. Eine
  Login-Bestätigung (z.B. von einem Anbieter mit älterer suite-kit-Version, der `kind` nicht kennt) wird für
  diesen Ablauf als falscher Typ abgelehnt.
* `voterKey = participant:<Participant.id>`, Art weiterhin `ACCOUNT`; als Name steht der vom Anbieter gelieferte
  Name. Ist man zugleich mit einem Verwaltungskonto angemeldet, zählt dieses.
* **Sitzung 24 Stunden:** Danach geht die Anmeldung wieder über den Anbieter - ein dort gelöschtes Konto oder eine
  entzogene Freigabe (in den Konto-Einstellungen dort) kommt so spätestens nach einem Tag nicht mehr durch.
  Wird `participants` abgeschaltet, gelten bestehende Sitzungen sofort nicht mehr; Stimmen bleiben gezählt.
* **Nicht erreichbar:** Von Teilnehmenden kennt dieses Tool keine Adresse - die Benachrichtigung nach einer
  Terminabstimmung erreicht sie nicht (rsvp-app benachrichtigt seine Gäste selbst, wenn eines seiner Events den
  Termin übernimmt).
* **Löschfrist:** wie Konten, 2 Jahre ohne Anmeldung; Stimmen bleiben gezählt, verlieren den Namen.

## Verifizierte Abstimmungen (Modus `RSVP`)

Beim Anlegen kann eine Abstimmung auf "Nur über rsvp-app" gestellt werden
(`Poll.voterIdentity = RSVP`). Dann gilt:

* Stimmen werden nicht mehr per Cookie, sondern per **verifizierter E-Mail**
  unterschieden (`voterKey = rsvp:<E-Mail>`) - dieselbe Person kann dadurch nicht mit
  einem zweiten Gerät oder einem gelöschten Cookie erneut abstimmen.
* Die E-Mail kommt aus einem **signierten Token**, den `rsvp-app` ausstellt (siehe
  "Token-Format" unten) und der als `?verify=...`-Parameter an den Abstimmungs-Link
  angehängt wird.
* **Fail-closed, kein anonymer Fallback:** Fehlt ein gültiger Token (kein Token,
  falsch signiert, abgelaufen, oder für eine andere Abstimmung ausgestellt), kann
  auf dieser Abstimmung schlicht nicht abgestimmt werden - auch nicht anonym. Sonst
  wäre die "eine Stimme pro Person"-Garantie wertlos.
* **Nur Zusagende können abstimmen, Absagen werden direkt blockiert:** Der Token
  trägt neben der E-Mail auch den aktuellen RSVP-Status (`attending`), frisch bei
  jedem Linkklick aus rsvp-app ermittelt - hat die Person für den verknüpften Termin
  abgesagt, wird das ebenfalls wie ein fehlender Token behandelt (kein Abstimmen).
  Sagt sie später wieder zu, schaltet sich das von selbst wieder frei, sobald sie den
  Link erneut aufruft.
* **Eine bereits abgegebene Stimme verschwindet bei nachträglicher Absage:** Zusätzlich
  zum Klick-Token schickt rsvp-app bei JEDER Zu-/Absage-Änderung aktiv einen
  signierten Webhook (`POST /api/rsvp-webhook`, siehe unten) - so verschwindet eine
  bereits gezählte Stimme auch dann, wenn die Person die Abstimmung selbst nie wieder
  aufruft.
* Alle Abstimmungen in anderen Modi ignorieren einen mitgeschickten `?verify=`-Token.

### Token-Format (Vertrag zwischen rsvp-app und diesem Tool)

Alle Nachrichten der Kopplung im gemeinsamen Format der Suite (`signLinkMessage`/`verifyLinkMessage` aus `suite-kit`,
Regeln in `suite-kit/docs/KONVENTIONEN.md`, „Anbindungen zwischen Tools“):

```
<base64url(JSON-Payload)>.<base64url(HMAC-SHA256(payloadPart, RSVP_VERIFICATION_SECRET))>
Payload: { "typ": "<Art>", "aud": "<Origin des Empfängers>", ...Felder, "iat": <Unix-Sekunden>, "exp": <Unix-Sekunden> }
```

* **`typ`** ist Pflicht und wird geprüft: Eine Nachricht der einen Art gilt nie als eine andere.
* **`aud`** ist der Origin des Empfängers (hier `BASE_URL`, in rsvp-app dessen `BASE_URL`): Eine Nachricht an rsvp-app
  gilt hier nicht und umgekehrt.
* **Gültigkeit** vom Empfänger begrenzt: höchstens 15 Minuten für Klick-Token und Meldungen (ausgestellt für 5-10
  Minuten), nur der Fragebogen-Nachweis bis 24 Stunden (er muss das Ausfüllen überdauern).

Von rsvp-app an dieses Tool (`app/lib/rsvp-verification.ts`):

* **`poll-access`** - Klick-Token (`?verify=...` am Abstimmungs-Link): `email`, `pollId` (Poll.id dieses Tools),
  `eventId` (Event.id in rsvp-app), `attending`. `aud` ist der Origin des Abstimmungs-Links.
* **`poll-attendance`** - Zu-/Absage (`POST /api/rsvp-webhook`, Body = der Token selbst, `text/plain`): `email`,
  `pollId`, `eventId`, `attending`. rsvp-app meldet nur bestätigte Adressen.
* **`poll-link`** - beim Speichern eines Abstimmungs-Links in rsvp-app (`POST /api/rsvp-poll-link`, höchstens 5
  Minuten gültig): `pollId`, `eventId`, `eventTitle`, `owner: { rsvpUserId, toolUserId|null }` (Event-Owner dort und,
  falls über den Verbund verknüpft, sein Konto hier). Antwort `{ ok, state: "linked" | "pending" | "not-needed" }`;
  rsvp-app speichert den Link in jedem Fall.
* **`poll-status`** - Nachfrage für „Mein Konto“ (`POST /api/rsvp-poll-status`, höchstens 5 Minuten gültig): `pollId`,
  `eventId`, `email` (oder `null`, wenn rsvp-app für die Person nicht einstehen kann). Antwort `{ open, closesAt, voted }`,
  bewusst **ohne Titel und Ergebnis**; ändert nichts und merkt auch keinen Termin vor. `voted` steht nur im Modus `RSVP`
  für den gebundenen Termin, sonst `null`. Über einen anderen Termin, ohne Adresse, bei erreichter Höchstzahl, nach dem
  Ende und bei Sitzungen heißt es `open: false`. rsvp-app zeigt damit offene Abstimmungen in der Übersicht von Konto und
  dessen App.
* **Bindung an einen Termin** (`Poll.rsvpEventId`, `app/lib/rsvp-binding.ts`): Den Abstimmungs-Link trägt in rsvp-app
  die Verwaltung des Termins frei ein - zugestimmt hat damit nicht, wem die Abstimmung gehört. Gebunden wird deshalb
  nur eine Abstimmung im Modus `RSVP` (nie eine in einem anderen Modus oder einer Sitzung - Meldungen dafür werden
  verworfen, ein Ergebnis geht nicht hinaus), und welcher Termin gilt, **entscheidet die Besitzerin**: Jeder Termin,
  der sich meldet (`poll-link`, Klick, Zu-/Absage), wird nur vorgemerkt (`RsvpEventCandidate`, höchstens 20 je
  Abstimmung). Die Verwaltungsseite zeigt Titel und Kennung, die Besitzerin bestätigt ihn („Das ist unser Termin“)
  oder verwirft ihn. Ohne Rückfrage bindet nur `poll-link` eines Termins, der ihrem über den Suite-Verbund verknüpften
  Konto gehört. Bis dahin kann niemand abstimmen (die Seite sagt „noch kein Termin bestätigt“). Danach gelten
  Klick-Token und Meldungen nur noch von diesem Termin, alle anderen werden verworfen (kein Abstimmen, keine
  gelöschten Stimmen, keine Umbindung). Das Ergebnis geht beim Schließen an diesen Termin (siehe "Ergebnis-Meldung"
  unten). Lösen kann die Bindung, wer die Abstimmung besitzt („Verknüpfung lösen“, auf Wunsch mit den Stimmen über
  diesen Termin) - danach gilt wieder erst ein bestätigter Termin. Nach dem Ende entfernt eine Absage keine Stimme
  mehr - das Ergebnis ist verkündet und gemeldet. Hintergrund: rsvp-app `docs/AUDIT-2026-11.md`, R-02 und R-04, und
  hier V-01/V-10.
* **`survey-access`** - Fragebogen-Nachweis (`?verify=...` an einem Fragebogen im Modus `RSVP`): `surveyId`, `sub`
  (Pseudonym) - siehe "Fragebogen für Gäste aus rsvp-app".
* **`assembly-*`** - Sitzungen, siehe "Sitzungen".

Von diesem Tool an rsvp-app: **`poll-result`** (Ergebnis-Meldung), **`poll-date-status`** und **`poll-date-set`**
(Terminabstimmung), **`assembly-*`**.

* `RSVP_VERIFICATION_SECRET` muss auf beiden Seiten identisch sein (gemeinsames
  HMAC-Secret, z.B. `openssl rand -hex 32`) - niemals das Secret selbst übertragen,
  nur damit signierte Tokens.
* `pollId` bindet den Klick-Token an GENAU diese eine Abstimmung - ein für Abstimmung A
  ausgestellter Token gilt nicht für Abstimmung B.
* Beide Seiten haben dieselben **festen Prüfnachrichten** in ihren Unit-Tests (`tests/unit/rsvp-verification.test.ts`
  hier, `tests/unit/poll-verification.test.ts` in rsvp-app): Ändert sich das Format, bricht der Test - dann beide
  Seiten in einem Zug ändern und gemeinsam ausrollen.
* Zum lokalen Testen ohne rsvp-app: `signRsvpTokenForTesting()` in `app/lib/rsvp-verification.ts` -
  bewusst nicht produktiv verlinkt, nur für Entwicklung/Tests.

## Konten

Jedes Tool der Suite (rsvp-app, dieses Tool, Seating, Zeitplan) hat **eigene, lokale
Konten** und ist damit vollständig allein nutzbar. Optional lassen sich Tools verbinden,
sodass man dasselbe Konto in mehreren nutzen kann - siehe "Konten-Verbund" unten.

**Begriffe (suite-weit gleich):** Ein **Verwaltungskonto** ist ein Konto mit der Rolle Admin, Creator
oder Moderator (Code: `User`) - die Konten in diesem Tool sind alle Verwaltungskonten, auch wenn ein
Moderator-Konto nur zum Abstimmen genutzt wird. Ein **Teilnehmendenkonto** ist ein Konto ohne
Verwaltungsrechte für Gäste und Abstimmende (im Tool Konto oder in rsvp-app, dort `GuestUser`). **Admin** ist
nur der Name einer Rolle, nie eine Kontoart ("Konto mit Admin-Rolle"). Die Kontenliste heißt in der
Oberfläche "Konten" (Pfad weiterhin `/nutzer`).

### Rollen

| Rolle | Darf |
| --- | --- |
| **ADMIN** | alles: alle Abstimmungen (auch Alt-Abstimmungen ohne Konto) ansehen/verwalten, Konten anlegen/löschen, Rollen vergeben |
| **CREATOR** | eigene Abstimmungen anlegen und verwalten, mit anderen teilen, Moderator-Konten einladen |
| **MODERATOR** | legt nichts selbst an, bearbeitet und schließt nur ihm freigegebene Abstimmungen |

Pro Abstimmung gibt es zwei Stufen (`app/lib/permissions.ts`, `getPollLevel` - die eine
zentrale Prüfung für jede Seite und jede Server Action):

* **owner** (Ersteller:in oder Admin): bearbeiten, schließen, **löschen, teilen**.
* **moderator** (per Freigabe): bearbeiten und schließen, **nicht** löschen oder weiter teilen.

Geteilt wird per E-Mail-Adresse mit einem **bestehenden** Konto (`PollAccess`); wer noch
keins hat, wird zuerst unter "Konten" (`/nutzer`) eingeladen oder meldet sich einmal über ein
verbundenes Tool an.

### Erstes Konto und weitere Konten

Es gibt keine öffentliche Registrierung. Das allererste Konto entsteht auf dem Server:

```bash
node create-user.js deine-email@domain.de ADMIN                 # lokal
docker compose run --rm abstimmungstool node create-user.js deine-email@domain.de ADMIN
```

Das Passwort wird verdeckt abgefragt (mind. 10 Zeichen). Weitere Konten lädt man unter
"Konten" (`/nutzer`) ein: Die Person bekommt einen Einmal-Link (7 Tage gültig) und legt ihr Passwort
**selbst** fest - kein Admin vergibt je ein Passwort für jemand anderen. Ohne `SMTP_HOST`
zeigt die Seite den Link dem Einladenden einmalig zum Weitergeben an. Nur Admins vergeben
die Rollen CREATOR/ADMIN; alle anderen laden ausschließlich Moderatoren ein.
Konten mit Admin-Rolle lassen sich in der Oberfläche bewusst weder ändern noch löschen (Schutz vor
Aussperren) und haben keinen Passwort-Reset per Mail - das geht nur per `create-user.js`.

### Alt-Abstimmungen (vor Einführung der Konten)

Abstimmungen ohne Besitzer (`Poll.ownerId = null`) bleiben mit dem alten Verwaltungs-Link
(`/[pollId]/verwalten?token=...`) erreichbar. Ein eingeloggtes Konto kann sie auf der
Verwaltungsseite **übernehmen** ("Meinem Konto zuordnen"); dabei wird der Token erneuert,
sodass jeder früher weitergegebene Link wertlos wird. Bei Abstimmungen **mit** Besitzer wird
der `creatorToken` bewusst ignoriert - sonst würde ein weiter gültiger Geheim-Link jede
Rechteverwaltung (z.B. entzogene Freigaben) aushebeln.

### Sicherheit

* **Gemeinsame Regeln der Suite:** `normalizeEmail` (`app/lib/form.ts`) ist nur noch ein Aufruf von `normalizeEmail` aus
  `suite-kit/web` (seit v0.17.0): genau eine nackte Adresse, Schreibweisen wie `<a@b.de>` oder `a@b.de;` werden
  abgelehnt. `clientIp` bleibt die volle Adresse, weil `ipRules` zweistufig zählt (siehe „Zweistufige IP-Zählung“).
  `tests/unit/suite-rules.test.ts` lässt die Regelsammlung `suite-kit/rules` gegen `normalizeEmail` und die Netz-Stufe
  von `ipRules` laufen: Kommt aus dem Audit eines anderen Tools eine Regel dazu, wird sie hier nach dem Update von
  suite-kit von selbst rot.
* **Passwörter:** scrypt (`node:crypto`, N=2^15, r=8, p=3) mit eingebetteten Parametern
  (später erhöhbar, alte Hashes werden beim nächsten Login aktualisiert). Mind. 10 Zeichen,
  keine Zeichenklassen-Regeln, Abgleich gegen naheliegende Fälle.
* **Passwort-Raten:** Drosselung pro IP **und** pro Ziel-E-Mail (`app/lib/throttle.ts`).
  10 Fehlversuche pro E-Mail bzw. 20 pro IP in 15 Minuten, danach Sperre bis zum Ende des
  Zeitfensters - bewusst **keine** dauerhafte Kontosperre, sonst könnte jeder fremde Konten
  lahmlegen. Fehlermeldung und Antwortzeit sind für bekannte und unbekannte Adressen
  gleich. Passwort-Reset-Anfragen sind ebenfalls gedrosselt (Mail-Flut) und antworten
  immer neutral. Gespeichert werden nur SHA-256-Hashes von IP/E-Mail.
* **`TRUST_PROXY_HOPS`** muss zur Umgebung passen (siehe `.env.example`, dort auch, wie man
  es misst): Nur so ist die IP für die Drosselung nicht durch einen selbst mitgeschickten
  `X-Forwarded-For`-Wert fälschbar. Beim Betreiber (Cloudflare → Nginx Proxy Manager) gemessen: `1`.
* **Sessions:** zufälliger Token im Cookie `__Host-session` (HttpOnly, Secure, SameSite=Lax,
  ohne Domain-Attribut - keine andere Subdomain kann es überschreiben), in der Datenbank
  nur als SHA-256-Hash. Neue Session bei jedem Login (Session-Fixation), Passwortwechsel
  beendet alle anderen Sitzungen. Einladungs-/Reset-Links: einmalig, befristet, nur als Hash.
* **Berechtigungen** werden serverseitig in jeder Server Action geprüft, nie nur in der
  Oberfläche. Server Actions prüfen zusätzlich den Origin (CSRF, Next.js-Standard).
* **Header** (Bausteine aus `suite-kit/web`, siehe `next.config.ts`, geprüft in `tests/e2e/headers.spec.ts`):
  `X-Frame-Options`/`frame-ancestors 'none'` (kein Einbetten), `nosniff`, `Referrer-Policy`, HSTS. Anmelden, Konto,
  Kontenliste, „Meine Abstimmungen“, Anlegen und alle Verwaltungs- und Bearbeitungsseiten zusätzlich `noindex` und
  `no-store`; Passwort-Reset, Stimm-Bestätigung und Tafel (Geheimnis in der URL) außerdem `no-referrer`. Einzige
  Ausnahme vom Einbett-Verbot ist `/fragebogen/<id>/einbetten`: dort `frame-ancestors 'self'` plus
  `EMBED_ALLOWED_ORIGINS` (`proxy.ts`, siehe "Fragebögen").
* **Gemeinsame Helfer aus suite-kit** statt eigener Kopien: `renderMail` für alle Mails (gemeinsame Vorlage der Suite, escapet selbst), `csvResponse` für
  die CSV-Exporte (Semikolon, CRLF, BOM, Formel-Schutz), `readLimitedText` für die Bodies der Anbindungen (413 über
  10 KB, schon beim Lesen begrenzt), `safeEqual` für Geheimnisse.

### Konten-Verbund mit anderen Tools (optional)

Über das gemeinsame Paket [`suite-kit`](https://github.com/druXter/suite-kit) (Protokoll,
Sicherheitsregeln und Format dort im README) kann man sich in diesem Tool mit einem Konto
eines anderen Tools anmelden - und umgekehrt. Es gibt **keinen zentralen Anbieter**: Jedes
Tool ist zugleich Anbieter (stellt Login-Bestätigungen aus) und Empfänger (nimmt sie an).

* **Konfiguration:** `SUITE_SIGNING_KEY` + `SUITE_TRUSTED_APPS` (Anbieter),
  `SUITE_IDPS` (Empfänger), siehe `.env.example`. Ohne sie keine Föderation, kein Button.
* **Bevorzugter Anbieter** (`SUITE_LOGIN_REDIRECT`, optional): ein Origin aus `SUITE_IDPS`. Die Login-Seite leitet
  ohne Sitzung direkt dorthin weiter, statt erst das Formular zu zeigen. Nach einem Fehlschlag, beim Zurücksetzen des
  Passworts und wenn dieses Tool selbst als Anbieter gefragt ist, erscheint wie gewohnt das Formular; der lokale Login
  bleibt über `/anmelden?local=1` erreichbar.
  Achtung: Auch wer mit Konto abstimmen will, landet dann beim bevorzugten Anbieter.
* **Kein Passwort-Austausch, kein gemeinsames Secret:** Bestätigungen sind mit Ed25519
  signiert, der öffentliche Schlüssel steht unter `/.well-known/suite-identity`.
* **Identität** ist (Anbieter, Konto-ID) - nie die E-Mail. Es gibt **kein automatisches
  Zusammenführen** über die E-Mail: Gibt es hier schon ein lokales Konto mit derselben
  Adresse, wird der Verbund-Login abgelehnt; man verknüpft bewusst unter `/konto` aus einer
  bestehenden Sitzung heraus.
* **Rollen** gibt der Empfänger, nie der Anbieter, und nur beim ersten Login: Admin des
  anderen Tools wird nur bei `mapAdminRole` hier Admin (sonst Creator), Moderatoren bleiben
  Moderatoren. Danach vergeben nur lokale Admins Rollen.
* **Keine Ketten:** Ein Tool bestätigt nur Konten mit lokalem Passwort, nie rein
  föderierte.
* **Erstes Passwort:** Wer sich nur über ein anderes Tool anmeldet, lässt sich unter `/konto` einen Einmal-Link an die
  eigene Adresse schicken (1 Stunde gültig, höchstens drei je Stunde) und kommt danach auch hinein, wenn das andere Tool
  ausfällt. Verlangt Sitzung **und** Postfach und gilt deshalb auch für Admins. Braucht SMTP
  (`tests/e2e/first-password.spec.ts`).
* Der Login-Ablauf läuft über `/api/suite/login` → Anbieter → `/api/suite/authorize` →
  `/api/suite/callback` (`app/api/suite/`).
* **Abmelden** wirkt nur in diesem Tool - es gibt bewusst kein gemeinsames Abmelden (Single Logout).
* **Schlüsselwechsel** beim Anbieter (`SUITE_SIGNING_KEY`, Ablauf im suite-kit unter `docs/PROTOCOL.md`): Eine
  Bestätigung mit unbekannter Schlüssel-ID lädt das Discovery-Dokument einmal neu (höchstens einmal pro Minute und
  Anbieter), danach gelten neuer und noch veröffentlichter alter Schlüssel. Getestet in `tests/e2e/suite.spec.ts`.
* **Fehlermeldungen:** Beim Login landen sie auf `/anmelden?error=…`, beim Verknüpfen aus
  `/konto` dagegen auf `/konto?error=…` - dort ist man eingeloggt, die Login-Seite würde
  sofort weiterleiten und die Meldung verschlucken. Ist die Sitzung inzwischen weg
  (abgelaufen, anderswo abgemeldet), geht auch ein Verknüpfen-Fehler auf `/anmelden`, weil
  `/konto` sonst selbst zum Login weiterleiten und den Code verlieren würde.

## Bewusste Grenzen (kein Missverständnis)

* **Kein Schutz vor Mehrfachabstimmung über mehrere Geräte/Browser** - das Cookie-
  basierte `voter_token` verhindert nur, im selben Browser mehrmals abzustimmen.
  Für eine kleine, vertraute Gruppe ist das ein bewusst akzeptierter Kompromiss,
  kein Sicherheitsversprechen für öffentliche Abstimmungen mit Fremden.
* **Die Drosselung beim Abstimmen bremst, verhindert aber nichts** - 30 neue
  Cookie-Identitäten pro IP und Stunde lassen sich mit wechselnden IPs umgehen. Wer
  verlässlich "eine Stimme pro Person" braucht, nimmt einen Modus mit echter Identität
  (siehe "Identität der Abstimmenden").
* **Datenschutzerklärung ist ein Entwurf** (`app/datenschutz/page.tsx`): Sie beschreibt,
  was das Tool tatsächlich speichert, ersetzt aber keine juristische Prüfung - vor dem
  Einsatz mit Externen prüfen lassen und bei Änderungen der Datenverarbeitung mitpflegen.
  Impressum und Verantwortlicher kommen aus den `IMPRESSUM_*`-Variablen.

Geplante Erweiterungen (u.a. Schutz vor Mehrfachabstimmung ohne rsvp-app, weitere
Abstimmungsarten, Suite-Verbund für Teilnehmendenkonten) stehen in `TODO.md`.

## Verknüpfung mit rsvp-app (umgesetzt)

Dieses Tool ist so angelegt, dass es *optional* von `rsvp-app` (separates Projekt,
eigenes Repo/Deployment) eingebunden werden kann und dabei dessen Nutzer-
Verifizierung übernimmt. Diese Anbindung ist ein **AddOn**, keine Voraussetzung -
beide Tools funktionieren immer auch komplett eigenständig voneinander, und eine
fehlende oder ungültige Verifizierung blockiert rsvp-app nie.

* **Token-ANNAHME (diese Seite):** siehe "Verifizierte Abstimmungen" oben -
  `verifyRsvpToken()` in `app/lib/rsvp-verification.ts`.
* **Token-AUSSTELLUNG (rsvp-app-Seite):** `Event.pollUrl`/`pollLabel` verlinken von
  der Event-Seite auf `/api/poll-link/[eventId]` in rsvp-app, das für einen
  eingeloggten, verifizierten `GuestUser` frisch bei jedem Klick einen Token
  signiert (`app/lib/poll-verification.ts` dort) und als `?verify=...` anhängt.
* Per Playwright über **beide echt laufenden Anwendungen gleichzeitig** verifiziert:
  ein anonymer rsvp-app-Besucher landet ohne Token und kann auf einer entsprechend
  markierten Abstimmung nicht abstimmen; ein eingeloggter, verifizierter rsvp-app-
  Nutzer landet mit Token, kann abstimmen, und ein erneuter Aufruf über rsvp-app
  ändert seine Auswahl statt eine zweite Identität anzulegen.
* Beide Seiten brauchen dasselbe gemeinsame Secret (hier `RSVP_VERIFICATION_SECRET`,
  in rsvp-app `POLL_VERIFICATION_SECRET`) - siehe "Token-Format" oben für den Vertrag.

## Namentliche Ergebnis-Anzeige (optional)

`Poll.showVoterNames` (Checkbox "Abstimmende namentlich anzeigen" beim Anlegen/
Bearbeiten) zeigt auf der öffentlichen Ergebnisseite zusätzlich zu den aggregierten
Zahlen, wer für welche Option gestimmt hat (`Vote.voterName`, je nach Modus Name oder
E-Mail, siehe `app/[pollId]/poll-results.tsx`). Standardmäßig aus. Im Modus `COOKIE` gibt
es Namen nur mit Pflicht-Namensfeld (siehe "Hürden"), sonst bleibt der Schalter ohne Wirkung.
Der Ersteller/die Erstellerin und alle Konten mit Verwaltungs-Berechtigung (Freigabe) sehen
die Namen auf der Verwaltungsseite immer, unabhängig von diesem Schalter. Das Abstimmformular
weist in allen Modi mit Namen darauf hin, wer sie sieht. Nach der ersten Stimme lässt sich die öffentliche
namentliche Anzeige nur noch abschalten: Wer mit „öffentlich bleibt das Ergebnis anonym“ abgestimmt hat, erscheint
nie mit Namen - auch nicht, wenn danach der Schalter oder die Sichtbarkeit („nur Verwaltung“ → öffentlich) wechselt.

## Verwaltung & Komfort

* **CSV-Export** (`app/[pollId]/verwalten/export/route.ts`): für alle, die die Abstimmung
  verwalten dürfen (bei Alt-Abstimmungen mit `?token=`). Semikolon, UTF-8 mit BOM (öffnet sich
  in einem deutschen Excel direkt). Enthält Zählstand, Teilnehmende, Ergebnis und - nur wenn
  die Stimmen Namen tragen - wer was gewählt hat. Bei geheimer Wahl vor dem Ende nur die Beteiligung; Abstimmungen
  einer Sitzung haben ihren eigenen Export (nur geschlossene). Textzellen, die mit `= + - @`, Tab oder Zeilenumbruch beginnen,
  bekommen ein `'` vorangestellt (Schutz vor CSV-/Formel-Injection über frei eingegebene Namen; Format aller Tools,
  `csvResponse` aus `suite-kit/web`).
* **QR-Code** zum Abstimmungslink, im Browser erzeugt (`app/ui/qr-code.tsx`, Paket `qrcode`). Links und Codes
  lassen sich per Knopf kopieren (`app/ui/copyable-field.tsx`).
* **Duplizieren** (`duplicatePoll`, unter "Einstellungen"): neue Abstimmung des eingeloggten Kontos mit Titel
  "(Kopie)", Optionen und Einstellungen - ohne Stimmen, Stimmlinks, bestätigte Adressen,
  Freigaben und ohne Schließdatum.
* **Ergebnis-Mail beim Schließen** (`Poll.notifyOwnerOnClose`, bei neuen Abstimmungen
  vorausgewählt, nur mit `SMTP_HOST`): geht an das besitzende Konto, egal ob manuell
  geschlossen oder per Cron. Schließen ist jetzt bedingt (`closedAt IS NULL` im WHERE), sodass
  ein doppelt abgeschicktes Formular oder der gleichzeitige Cron Meldung und Mail nicht
  wiederholen (`app/lib/poll-closed.ts`).
* **Mindestbeteiligung** (`Poll.quorum`): Während der Abstimmung steht "es fehlen noch N",
  danach bei Verfehlen "nicht beschlussfähig" (Seiten, CSV, Mail, rsvp-app). Die Auswertung liegt
  an einer Stelle (`app/lib/results.ts`).
* **Nach dem Ende** (geschlossen oder Enddatum erreicht) bleibt unter „Einstellungen“ alles, was das Ergebnis
  berührt: Optionen, Mindestbeteiligung, Art, Grenzen, Höchstzahl und Enddatum (das Formular sperrt die Felder,
  `updatePoll` ignoriert sie auch in einem von Hand gebauten Formular). Titel, Beschreibung, Sichtbarkeit und
  Benachrichtigung lassen sich weiter ändern. Eine Stimme, die erst nach dem Schließen ankommt (z.B. während der
  Abfrage der Anwesenheit bei rsvp-app), wird nicht mehr gespeichert („geschlossen, bevor deine Stimme ankam“).

## Live-Runden (wie Kahoot)

Eine eigene Art neben der Abstimmung (`LiveSession` mit `LiveQuestion`/`LiveAnswer`, Teilnehmende
`LivePlayer`, Antworten `LiveResponse`; Logik in `app/lib/live.ts`, Aktionen in `app/live-actions.ts`):
Die Verwaltung zeigt die Fragen im Raum auf einer Leinwand, alle antworten gleichzeitig auf dem Handy.

* **Anlegen** (`/live/neu`, Creator/Admin, auch über "Meine Abstimmungen"): Titel, bis 50 Fragen mit
  Zeitlimit (5-240 s oder ohne) und optional einem Bild. Bearbeiten nur, solange niemand geantwortet hat.
* **Duplizieren** (Verwaltungsseite, "Weitere Aktionen"; `copyLive`): neue Runde mit denselben Fragen, eigenen Kopien
  der Bilder, Team-Modus bzw. Minigolf und neuer PIN, ohne Teilnehmende, Antworten, Freigaben und Bildschirm-Link - danach geht es
  gleich in den Editor. Auch für Konten mit Freigabe, die Kopie gehört dem Konto, das dupliziert (nicht für Moderatoren).
* **Fragen aus Text** (Editor, `app/lib/live-import.ts`, läuft im Browser): eine Frage pro Zeile
  ("Frage / richtige Antwort / falsche Antworten", auch mit `|`, `;` oder Tab aus einer Tabelle) oder Blöcke wie aus einer
  Notiz oder einem Chat (Frage, darunter die Antworten; richtig mit ✓, `[x]`, `*`, "(richtig)" oder einer Zeile
  "Antwort: B"). Ist nichts markiert, gilt die erste Antwort als richtig (abschaltbar, dann Umfrage) und die Antworten
  werden gemischt; mehrere richtige werden zur Mehrfachauswahl, eine einzige Antwort zum Freitext. Übersprungene und
  gekürzte Zeilen werden gemeldet.
* **Fragen von der KI** (Editor, `app/lib/live-ai.ts`, `suggestLiveQuestions` über `askAi` aus suite-kit): Thema, Anzahl
  (bis 20) und Schwierigkeit → Auswahlfragen mit einer richtigen und drei falschen Antworten. An OpenAI gehen nur diese
  drei Angaben. Ohne `OPENAI_API_KEY` gesperrt; höchstens 15 Vorschläge pro Konto und Stunde, 50 pro Tag (`quizRules`).
  Text und KI hängen die Fragen nur ins Formular (leere Fragen weichen), gespeichert wird erst nach dem Prüfen mit der Runde.
* **Team-Modus** (`LiveSession.teamMode`): ein Handy pro Team, der Spitzname ist der Teamname. In der Lobby kann das Team
  freiwillig eintragen, wer mitspielt (`LivePlayer.members`, höchstens 120 Zeichen); das steht auf der Leinwand, im
  Treppchen, auf der Verwaltungsseite und im CSV. Gewertet wird wie sonst. Link und QR-Code tragen `&team=1`, damit die
  Beitrittsseite "Teamname" sagt - aus der PIN allein leitet sie das nicht ab, sonst ließen sich dort ohne Drosselung
  gültige PINs erkennen.
* **Minigolf** (`LiveSession.golf`, "Wer hat schon mal …?"): Alle antworten **anonym** mit Ja oder Nein und schätzen, wie
  viele Ja sagen (sich selbst mitgezählt). Jede Stelle daneben ist ein Punkt, die wenigsten Punkte gewinnen.
  * Gewertet wird nur die Frageart `GUESS`, die es nur hier gibt; andere Fragen sind Umfragen ohne Lösung (Editor und
    `parseQuestions`), weil sich Abweichungen und Quizpunkte bis 1000 nicht mischen lassen. Nicht zusammen mit dem Team-Modus.
  * Ohne Antwort und für Fragen vor dem eigenen Beitritt gibt es die schlechteste Abweichung der Frage + 1 - sonst gewänne,
    wer nicht mitspielt. Die Punkte rechnet `standings` beim Anzeigen aus (`guessResult`), `LiveResponse.points` bleibt 0.
  * **Anonymität:** Das Ja oder Nein erhöht nur einen Zähler (`LiveQuestion.yesCount`) und steht nirgends bei der Person;
    an der Antwort hängt nur die Schätzung. Bis zur Auflösung zeigt keine Ansicht die Ja-Zahl, auch Verwaltungsseite und
    CSV nicht (`isSettled`), denn am Hochzählen ließe sich ablesen, wer Ja gesagt hat. Unter 3 Antworten
    (`GUESS_MIN_ANSWERS`) gibt es kein Ergebnis und keine Punkte.
  * **Grenze:** Sagen alle dasselbe, ist die Antwort aller bekannt. Die einzelnen Schätzungen mit Spitznamen sieht nur die
    Verwaltung; eine Schätzung von 0 legt ein eigenes Nein nahe.
  * **Warteliste** (`LiveSession.suggestOpen`, `LiveSuggestion`): Teilnehmende schlagen auf dem Handy eigene Fragen vor, in
    der Lobby und immer, wenn sie gerade nichts beantworten müssen - höchstens 3 wartende pro Person, 100 pro Runde,
    zurückziehen geht jederzeit. Gespielt wird nur, was die Verwaltung auf der Leinwand unter "Warteliste" übernimmt: als
    nächste Frage oder ans Ende (`takeSuggestion`; Zeitlimit wie die letzte Ja/Nein-Frage der Runde, sonst 30 s).
    Ablehnen löscht. Die Liste ist eingeklappt und fehlt auf dem Bildschirm-Link (`loadView`, `screen`), damit nichts
    Ungeprüftes an der Wand steht. Einschalten im Editor oder jederzeit auf der Leinwand; mit Warteliste darf eine Runde
    auch ohne eigene Fragen anfangen.
  * Von wem ein Vorschlag ist, zeigt keine Ansicht. Gespeichert ist es nur, solange er wartet: Beim Übernehmen, Ablehnen
    und am Ende der Runde wird die Zeile gelöscht. Übernommene Fragen bleiben in der Runde, auch nach "Neu starten".
* **Fragearten** (`LiveQuestion.kind`):

  | Art | Handy | Quiz, wenn … | Punkte |
  | --- | --- | --- | --- |
  | `CHOICE` Auswahl | ein farbiger Knopf | mindestens eine Antwort als richtig markiert (bei mehreren zählt jede davon) | 500-1000 nach Schnelligkeit |
  | `MULTI` Mehrfachauswahl | Knöpfe an-/abwählen, abschicken | Antworten als richtig markiert | wie oben, nur bei genau der richtigen Kombination |
  | `RANKING` Rangfolge | alle Antworten der Reihe nach antippen (zuerst der Favorit), abschicken | „Diese Reihenfolge ist die richtige“ angehakt | wie `CHOICE`, nur bei genau der richtigen Reihenfolge |
  | `ESTIMATE` Schätzfrage | Zahl (Komma oder Punkt), optional Einheit | ein richtiger Wert eingetragen | nach Nähe: genau 1000, am Rand der Toleranz 500, außerhalb 0 (`estimatePoints`; Toleranz Standard 10 %) |
  | `WORDCLOUD` Wortwolke | ein Begriff (höchstens 40 Zeichen) | nie | keine |
  | `TEXT` Freitext | Antwort eintippen (höchstens 100 Zeichen) | mindestens eine richtige Antwort eingetragen (weitere Schreibweisen möglich) | wie `CHOICE`, wenn die Antwort passt (`textMatches`) |
  | `GUESS` Ja/Nein mit Schätzung | Ja oder Nein und eine Zahl von 0 bis zur Zahl der Teilnehmenden | immer, nur in Minigolf-Runden | Abstand zur Zahl der Ja-Stimmen, wenige sind gut |

  Ohne richtige Lösung ist eine Frage eine Umfrage. Die **Rangfolge** wertet nach Borda wie die Rangfolge bei
  Abstimmungen (`rankingResult`): Platz 1 von n Antworten bringt n − 1 Punkte, Platz 2 n − 2 usw.; die Leinwand zeigt
  danach die gemeinsame Rangfolge mit Balken, Durchschnittsplatz und wie oft eine Antwort vorn lag, die Handys die
  Rangfolge mit Durchschnittsplatz. Gezählt werden nur vollständige Reihenfolgen (jede Antwort genau einmal, prüft
  der Server). Als Quiz (z.B. „Sortiere nach Erscheinungsjahr“) ist die Reihenfolge im Editor die Lösung (alle
  Antworten `isCorrect`, ↑/↓ zum Verschieben); Leinwand und Handys zeigen sie gemischt - fest je Frage und nie schon
  richtig (`rankingOrder`) -, nach der Auflösung „x von y genau richtig“ und die Lösung. Die Schätzfrage zeigt nach der Auflösung einen
  Zahlenstrahl mit allen Schätzungen und dem richtigen Wert sowie Median, Durchschnitt und Spanne. Die
  Wortwolke wächst auf der Leinwand schon während der Frage mit (sie verrät nichts), gleiche Begriffe
  zählen unabhängig von Groß-/Kleinschreibung zusammen; ein Klick auf ein Wort blendet es aus
  (`LiveResponse.hidden`, auch im Ergebnis und auf den Handys) - gegen Unpassendes an der Wand.
  Freitext vergleicht ohne Groß-/Kleinschreibung, Akzente, ß/ss, Satzzeichen und Leerzeichen und verzeiht
  kleine Tippfehler (ab 5 Zeichen einer, ab 9 zwei; vertauschte Nachbarn zählen als einer). Abkürzungen
  oder Spitznamen trägt man als weitere Schreibweise ein. Nach der Auflösung zeigt die Leinwand die
  richtigen Antworten, "x von y richtig" und die gegebenen Antworten (zusammengefasst, passende grün);
  ohne eingetragene Antwort ist es eine offene Frage, die nur die Antworten zeigt. Eine Antwort antippen
  → **"Als richtig werten" / "Doch nicht richtig"** oder ausblenden: Die Wertung gilt für alle gleichen
  Antworten (`LiveResponse.judgedCorrect`, `judgeLiveText`), die Punkte werden nach der gemessenen
  Antwortzeit neu berechnet, Handys und Rangliste sehen es sofort. Werten geht nur bei abgeschlossenen
  Fragen; entspricht die Wertung wieder dem automatischen Abgleich, wird sie gelöscht. Gewertete Antworten
  tragen einen gestrichelten Rahmen, im CSV-Export "ja (gewertet)".
* **Bilder zu Fragen** (`LiveImage`): Der Editor verkleinert das Bild im Browser auf höchstens 1600 px und
  kodiert es als JPEG neu - das hält den Upload klein und entfernt EXIF-Daten wie den Aufnahmeort.
  Der Server prüft Größe (höchstens 1,5 MB) und Format am Dateiinhalt (JPEG, PNG, WebP, GIF; kein SVG,
  `app/lib/live-images.ts`). Gespeichert in der Datenbank (damit in der täglichen Sicherung und mit der
  Runde gelöscht), ausgeliefert unter `/api/live/bild/<id>` nur an Verwaltende und Beigetretene, mit
  strenger CSP. Da alle Fragen in einer Server Action gehen, ist `serverActions.bodySizeLimit` in
  `next.config.ts` auf 16 MB gesetzt.
* **Bild aufdecken** (`LiveQuestion.imageReveal`, z.B. Promi oder Sehenswürdigkeit erraten): Die Leinwand
  legt 5 × 5 Kacheln über das Bild, die in einer pro Frage festen, zufälligen Reihenfolge aufgehen
  (`app/lib/live-reveal.ts`) - mit Zeitlimit gleichmäßig bis zum Ablauf, zusätzlich per Knopf "Stück
  aufdecken" (`LiveSession.revealSteps`, ohne Zeitlimit der einzige Weg). Wer früher richtig antwortet,
  bekommt wie immer mehr Punkte. Die Handys zeigen währenddessen nur einen Hinweis auf die Leinwand; die
  Bild-Adresse liefert Teilnehmenden ein solches Bild erst ab der Auflösung, damit es niemand vorab ganz
  ansehen kann.
* **Beitreten** ohne Konto auf `/live` (auch über das Feld auf der Startseite): 6-stellige PIN von der
  Leinwand bzw. QR-Code (füllt die PIN vor) und ein Spitzname (eindeutig pro Runde, Groß-/Kleinschreibung
  egal, höchstens 24 Zeichen). Der Browser bekommt ein Cookie `live_<id>` (12 Stunden), in der Datenbank
  liegt nur dessen SHA-256-Hash. Wer das Cookie hat, kommt über PIN oder Link wieder ins Spiel.
* **Leinwand** (`/live/<id>/praesentieren`, Owner, Admins und Freigaben; deckt die Seite ganz ab, Knopf
  "Vollbild"): Lobby mit PIN, QR-Code und Teilnehmenden (antippen = entfernen), "Beitritt sperren" →
  Frage mit Countdown und "x von y haben geantwortet" → Auflösung (Verteilung, richtige Antwort) →
  Rangliste (nur nach Quizfragen, Top 5) → … → Siegertreppchen (Top 10, bei reinen Umfragen "Danke").
  Weiter schaltet nur die Verwaltung; eine Frage löst sich zusätzlich von selbst auf, wenn die Zeit um ist
  oder alle geantwortet haben. Jeder Schritt trägt die gesehene `version` mit - ein Doppelklick oder eine
  zweite Leinwand schaltet nicht doppelt weiter. Die Leinwand hält den Bildschirm wach (Screen Wake Lock).
* **Bildschirm** (`/live/<id>/bildschirm?k=<screenKey>`, z.B. für den TV): dieselbe Ansicht wie die Leinwand,
  aber ohne Anmeldung und ohne Knöpfe (kein Weiterschalten, Entfernen, Werten oder Ausblenden, kein Link in
  die Verwaltung). Gesteuert wird mit "Leinwand öffnen" auf einem anderen Gerät, etwa dem Handy - beide
  laufen im Gleichtakt. Den Link erzeugt die Verwaltung im Abschnitt "Bildschirm" (mit QR-Code), "Neuen Link
  erzeugen" oder "Abschalten" macht den alten sofort wertlos (ein offener Bildschirm zeigt dann nichts mehr). Wie die Tafel einer Sitzung: zufälliger
  Schlüssel (`LiveSession.screenKey`), Vergleich in konstanter Zeit, kein Referer, kein Cache, kein Index; Bilder
  zur Frage bekommt der Bildschirm mit demselben Schlüssel.
* **Ton** (`app/live/sound.ts`): Knopf "Ton an"/"Ton aus" auf Leinwand und Bildschirm - Musik in der Lobby, Klang zu
  Frage, Auflösung und Ergebnis, Ticken in den letzten 5 Sekunden. Im Browser mit Web Audio erzeugt, keine Dateien und
  keine fremden Aufnahmen. Anfangs aus und je Gerät gemerkt (`localStorage` `live-ton`), damit Leinwand und TV nicht
  gleichzeitig spielen; Browser erlauben Ton erst nach einem Klick, nach dem Neuladen reicht einer irgendwohin.
* **Handy:** farbige Knöpfe mit denselben Formen wie auf der Leinwand (Dreieck, Raute, Kreis, Quadrat,
  Stern, Sechseck), die **erste Antwort zählt**, danach "richtig/falsch", Punkte und Platz.
* **Punkte wie bei Kahoot** (`pointsFor`): richtig = 1000 × (1 − Antwortzeit / Zeitlimit / 2), also
  500-1000 je nach Schnelligkeit, ohne Zeitlimit 1000; falsch oder keine Antwort = 0. Die Zeit misst der
  Server ab Fragebeginn, Antworten bis 1 s nach Ablauf zählen noch (Netzlaufzeit).
* **Echtzeit per Long-Polling** (`app/api/live/[id]/route.ts`): Die Ansicht fragt mit dem Fingerabdruck
  der zuletzt gesehenen Daten; der Server antwortet sofort bei einer Änderung, sonst nach spätestens
  25 s. Geweckt wird über ein prozessinternes Signal (`notifyLive`, an `globalThis`, weil Next.js Route
  Handler und Server Actions getrennt bündelt), zur Sicherheit wird alle 5 s und zum Ende des Zeitlimits
  selbst nachgesehen. Antworten und Beitritte wecken nur die Leinwand, nicht alle Handys. Bewusst kein
  WebSocket/SSE: normale HTTP-Antworten laufen ohne Sonderkonfiguration durch Cloudflare und Nginx.
  Läuft das Tool je in mehreren Prozessen, funktioniert es weiter, nur mit bis zu 5 s Verzögerung.
* **Vor der Auflösung** enthält keine Ansicht (auch nicht die der Leinwand) die richtige Antwort oder die
  Verteilung, die Ansicht der Handys auch kein Bild, das aufgedeckt wird.
* **Verwaltungsseite** (`/live/<id>/verwalten`, Reiter Übersicht und - solange niemand geantwortet hat - Fragen):
  Kennzahlen, Beitrittslink mit QR-Code, Bildschirm-Link, Ergebnisse je Frage,
  Rangliste, **CSV-Export** (`/live/<id>/verwalten/export`: Verteilung je Frage, Rangliste und jede Antwort
  mit Spitzname, richtig, Punkten und Antwortzeit; Schutz vor CSV-Injection wie beim Abstimmungs-Export,
  `app/lib/csv.ts`), "Neu starten" (Teilnehmende und Antworten löschen, neue PIN - für die nächste Gruppe
  mit denselben Fragen) und Löschen. Admins sehen alle Runden. Wird ein Konto gelöscht, gehen seine Runden
  wie seine Abstimmungen an den löschenden Admin.
* **Gemeinsam moderieren** (`LiveAccess`, wie bei Abstimmungen, `getLiveLevel` in `app/lib/live.ts` als
  einzige Prüfung): Owner und Admins teilen eine Runde per E-Mail-Adresse mit einem bestehenden Konto. Das
  Konto darf präsentieren, bearbeiten, neu starten und exportieren - nicht löschen und nicht weiter teilen.
  Geteilte Runden stehen unter "Meine Abstimmungen".
* **Schutz:** falsche PINs zählen pro IP (30 in 15 Minuten, ein erfolgreicher Beitritt gibt seinen
  Versuch zurück), Beitritte pro IP und Runde (200 pro Stunde - eine ganze Klasse sitzt oft hinter einer
  Adresse), höchstens 500 Teilnehmende pro Runde. Spitznamen werden nicht geprüft - die Leinwand zeigt
  alle und kann entfernen bzw. den Beitritt sperren.
* **PINs** sind nur vergeben, solange eine Runde nicht beendet ist. Der Cleanup-Cron gibt PINs von
  Runden frei, an denen sich 24 Stunden nichts getan hat; beim Öffnen der Leinwand gibt es eine neue.
* **Grenze:** Wer sein Cookie löscht, kann mit neuem Spitznamen erneut beitreten (für ein Spiel im Raum
  akzeptiert, die Leinwand sieht es).

## Fragebögen

Eine eigene Art neben Abstimmung und Live-Runde (`Survey` mit `SurveyQuestion`/`SurveyOption`, Abgaben
`SurveyResponse` mit `SurveyAnswer`; Logik in `app/lib/survey.ts`, Aktionen in `app/survey-actions.ts`, Konzept in
`docs/KONZEPT-FRAGEBOGEN.md`): mehrere Fragen ohne Gewinner, z.B. Feedback nach einem Event.

* **Anlegen** (`/fragebogen/neu`, Creator/Admin, auch über "Abstimmungen"): Titel, Beschreibung, wer antworten darf,
  bis 50 Fragen. Pro Frage Text, optionaler Hinweis, Pflicht ja/nein und die Art:

  | Art | Eingabe | Auswertung |
  | --- | --- | --- |
  | `SINGLE` Einfachauswahl | Radiobuttons, 2-20 Optionen | Anzahl und Anteil der Antwortenden der Frage |
  | `MULTI` Mehrfachauswahl | Checkboxen, optional höchstens n | wie oben (Summe der Anteile kann über 100 % liegen) |
  | `TEXT` Freitext | einzeilig (300 Zeichen) oder mehrzeilig (2000) | Liste, neueste zuerst |
  | `SCALE` Lineare Skala | ein Wert von 0/1 bis 2-10, Beschriftung der Enden | Verteilung, Durchschnitt, Median |
  | `GRID_SINGLE` Raster, eine pro Zeile | 1-20 Zeilen (Aussagen) × 2-10 Spalten, je Zeile eine Spalte | Tabelle je Feld: Anzahl und Anteil der Antwortenden der Zeile |
  | `GRID_MULTI` Raster, mehrere pro Zeile | wie oben, je Zeile beliebig viele Spalten | wie oben |
  | `SCALE_GRID` Skalen-Raster | 1-20 Zeilen mit derselben Skala (wie `SCALE`): Gegensatzpaare (`labelRight`, z.B. UEQ-S) oder Aussagen | je Zeile und gesamt n, Durchschnitt, zentriert (minus Skalenmitte, bei 1-7 also -3…+3), Lage auf der Skala; im CSV eine Spalte je Zeile |
  | `INFO` Überschrift / Text | keine Frage: Überschrift (`text`, wie ein Fragentitel) und/oder Text (`hint`, bis 2000 Zeichen) | nur als Zwischenüberschrift, nicht im CSV |

  **Titel ausblenden** (`hideTitle`, jede Frage): Der Titel ist nur für Screenreader da, in Auswertung und CSV steht er
  weiter. Die Frage schließt ohne Trennlinie an den Block davor an. Bei Pflicht zeigen Raster das Sternchen an jeder
  Zeile. Der Editor warnt, wenn eine solche Frage dadurch an eine andere Frage statt an eine Überschrift anschließt.
  **Nummern** (`app/lib/survey-numbers.ts`, auch im Editor genutzt): Fragen mit sichtbarem Titel zählen; eine
  Überschrift, auf die direkt Fragen mit ausgeblendetem Titel folgen, ist deren Titel und bekommt die Nummer (die Gruppe
  zählt als eine Frage, Auswertung und CSV zeigen bei allen Fragen der Gruppe diese Nummer). Andere Text-Blöcke bleiben
  ohne Nummer. `Survey.numbered` (Einstellungen, "Fragen nummerieren") schaltet alle Nummern ab.
  **"+ UEQ-S einfügen"** im Editor legt eine Anleitung (`INFO`) und die acht Gegensatzpaare des UEQ-S als zwei
  Skalen-Raster 1-7 mit ausgeblendetem Titel an (pragmatische und hedonische Qualität) - für Teilnehmende ein Block,
  in der Auswertung stehen beide Skalenwerte zentriert wie in der offiziellen UEQ-Auswertung.
  **Antwort mit Textfeld** (`SurveyOption.allowText`, Einfach-/Mehrfachauswahl, z.B. "Sonstiges: ___"): unter der Antwort
  ein Eingabefeld (`q_<Frage>_text_<Option>`), Tippen kreuzt die Antwort an. Der Text landet in `SurveyAnswer.text`,
  aber nur bei gewählter Antwort; die Auswertung listet die Texte unter der Antwort, das CSV als "Sonstiges: Text".
  **Englisch** (`?lang=en`, z.B. aus der zweisprachigen Campus-App): feste Texte der Ausfüllseite (Knöpfe, Hinweise,
  Danke, Prüfmeldungen) auf Englisch (`app/lib/survey-i18n.ts`), die Sprache bleibt beim Absenden erhalten. Fragen,
  Beschreibung und Danke-Text bleiben, wie die Verwaltung sie geschrieben hat.
  **Ausweich-Antwort** (`optOutLabel`, nur Skalen-Raster, z.B. "nicht genutzt"): je Zeile ein gestrichelter Knopf
  neben der Skala (mobil darunter über die ganze Breite, ab `sm` als letzte Spalte), Formularwert `x`, gespeichert als
  `SurveyAnswer.optOut` ohne `number`. Zählt als beantwortet (auch bei Pflicht), nie im Mittelwert; die Auswertung
  zählt sie je Zeile in einer eigenen Spalte, im CSV steht ihr Text.
  **Skalen-Raster mobil:** je Zeile ein Block, bei Gegensatzpaaren beide Begriffe über den Knöpfen, bei Aussagen die
  Skalenenden darunter; ab `sm` "links | Knöpfe | rechts" bzw. "Aussage | Knöpfe", die Knöpfe aller Zeilen untereinander.

  Raster: Zeilen und Spalten sind beide `SurveyOption` (`isRow`), eine Antwort trägt `rowId` (Zeile) und `optionId`
  (Spalte), das Formularfeld heißt `q_<Frage>_<Zeile>`. Pflicht heißt: jede Zeile beantworten. **Mobil** (unter `sm`)
  wird jede Zeile ein eigener Block mit den Spalten als großen Knöpfen, ab `sm` eine Tabelle mit Spaltenköpfen
  (`grid-input.tsx`) - jedes Feld gibt es nur einmal, die Ansicht wechselt allein per CSS, auch ohne JavaScript.
* **Wer darf antworten** (`Survey.identity`, gesperrt nach der ersten Antwort): `ANONYMOUS` (Standard) - jede Abgabe ist
  eine neue Antwort, nichts im Browser gespeichert, funktioniert auch eingebettet überall; `COOKIE` - eine Antwort pro
  Gerät (`voter_token` wie bei Abstimmungen, `voterKey` `cookie:…`), änderbar bis zum Ende, vorausgefüllt; `RSVP` -
  Feedback nach einem Event in rsvp-app (siehe unten "Fragebogen für Gäste aus rsvp-app"), eine Antwort pro Zusage
  (`voterKey` `rsvp:<Pseudonym>`), änderbar bis zum Ende. Nur wählbar mit `RSVP_VERIFICATION_SECRET`.
* **Ausfüllen** auf `/fragebogen/<id>`, ohne JavaScript bedienbar: Pflicht über die eingebaute Formularprüfung,
  Mehrfachauswahl mit Grenze zusätzlich im Browser (`multi-choice.tsx`); `submitSurvey` prüft alles noch einmal
  (`parseSurveyAnswers`). Gedrosselt pro IP und Fragebogen (200 pro Stunde, anonym jede Abgabe, sonst die erste).
  Danach ein Danke-Text (einstellbar). Ergebnisse sieht nur die Verwaltung.
* **Einbetten** (`/fragebogen/<id>/einbetten`): ohne Kopf- und Fußzeile (`[data-embed]` in `globals.css`), durchsichtig,
  meldet seine Höhe per `postMessage({ type: 'abstimmungstool:hoehe', id, height })` und zusätzlich im Format der
  Suite (`{ type: 'suite:height', height }`, suite-kit `EmbedHeight`, Idee Q10 - so liest es die Startseite). Die Verwaltung zeigt den
  fertigen Schnipsel (iFrame plus Listener für die Höhe). Voraussetzungen:
  * Die einbettende Seite steht in `EMBED_ALLOWED_ORIGINS` (`.env`, durch Leerzeichen getrennt, Platzhalter nur als
    erste Subdomain, z.B. `https://campus-koblenz.app https://*.ramonroeser.de`). `proxy.ts` setzt daraus zur Laufzeit
    `frame-ancestors`; ungültige Einträge fallen weg. Alle anderen Seiten bleiben uneinbettbar (`next.config.ts`
    nimmt nur diesen Pfad von `X-Frame-Options: DENY`/`frame-ancestors 'none'` aus).
  * Die einbettende Seite erlaubt das Tool in ihrer eigenen CSP (`frame-src https://vote.…`).
  * `COOKIE` funktioniert eingebettet nur in Apps unter derselben Domain (`*.ramonroeser.de`); in anderen (Campus-App)
    blockieren Browser das Cookie als Drittanbieter-Cookie. Die Seite prüft das im Browser und zeigt dann statt des
    Formulars einen Knopf, der den Fragebogen in einem neuen Tab öffnet. Für solche Apps `ANONYMOUS` wählen.
  * Kein Service Worker im iFrame (`pwa-register.tsx`).
* **Verwaltung** (`/fragebogen/<id>/verwalten`, Rahmen wie bei Live-Runden, indigo Themenmarke): Kennzahlen, Link,
  QR-Code, Einbetten, Auswertung je Frage, CSV-Export (Auswertung und jede Abgabe als Zeile), Schließen/Wieder öffnen,
  gemeinsam verwalten (`SurveyAccess`: alles außer Antworten löschen, Löschen, Teilen). **Bearbeiten**: Grunddaten,
  Danke-Text und Enddatum jederzeit, Fragen und "wer darf antworten" nur ohne Antworten - nach einem Probedurchlauf
  "Alle Antworten löschen" (nur Owner).
* **Schutz vor Manipulation** (getestet in `tests/e2e/survey-security.spec.ts`):
  * **Einmal-Token** im Formular (`app/lib/survey-token.ts`): HMAC über Fragebogen, Zeitpunkt und Nonce
    (`SURVEY_FORM_SECRET`), höchstens 20 h alt, frühestens `SURVEY_MIN_FILL_MS` (Standard 3 s) nach dem Laden, und nur
    einmal verwendbar (Nonce als Hash in `LoginThrottle`, 24 h). Ein Skript muss für jede Abgabe die Seite laden und
    warten, statt ein Formular beliebig oft abzuschicken. Dazu ein unsichtbares Lockfeld (`website`): ausgefüllt sieht
    es für den Bot nach Erfolg aus, gespeichert wird nichts.
  * **Drosselung** je Netz und Fragebogen: `Survey.submitLimit` Abgaben pro Stunde (Standard 200, unter "Bearbeiten"
    einstellbar, 10-5000). Abgelehnte Abgaben zählt `Survey.throttledCount`, die Übersicht meldet sie - so fällt auf,
    wenn die Grenze echte Teilnehmende trifft (viele im selben WLAN), statt still Antworten zu verlieren.
  * **Zweistufige IP-Zählung** (`ipRules` in `app/lib/throttle.ts`, gilt für alle Drosseln des Tools, Grenzen in
    `app/lib/throttle-limits.ts`): IPv4 je Adresse mit einer NAT-tauglichen Netz-Grenze (ein Uni-WLAN hinter einem NAT ist
    eine Adresse); IPv6 je /64-Netz mit derselben Netz-Grenze UND je einzelner Adresse mit einer kleineren. Je Adresse
    allein ließe sich jede Grenze mit wechselnden Adressen aus dem eigenen /64 umgehen, je /64 allein würde ein Hörsaal im
    gemeinsamen /64 eines Uni-WLANs gemeinsam gesperrt. Beim Zugangscode zählen (wie bei Login und Live-PIN) nur
    Fehlversuche. Gefälschte vordere `X-Forwarded-For`-Einträge zählen nicht (live geprüft, `TRUST_PROXY_HOPS=1` hinter
    dem Cloudflare-Tunnel); deshalb lauscht der Container nur auf `127.0.0.1:3006`.
  * **Größe:** Abgaben an die öffentlichen Fragebogen-Seiten höchstens 512 KB (`proxy.ts`), statt der globalen 16 MB.
  * **Aufräumen:** Die Übersicht listet einzelne Abgaben, gruppiert identische ("12× identisch", typisch für Skripte)
    und zeigt die Abgaben der letzten Stunde; Owner können einzelne oder alle identischen löschen.
  * Eingaben: nur Optionen der jeweiligen Frage, Skalenwerte als ganze Zahl im Bereich, Texte gekürzt, Ausgabe nur
    als Text (React), CSV mit Schutz vor Formeln (`csvCell`). Alle Verwaltungsaktionen prüfen die Berechtigung am
    Fragebogen selbst - manipulierte `surveyId`/`responseId` in Formularen bewirken nichts (IDOR-Test).
* **Grenze:** Anonym lässt sich mehrfaches Ausfüllen nicht verhindern, nur bremsen und im Nachhinein aufräumen: Wer viele
  IP-Adressen hat (z.B. viele Handys im Mobilfunk), kommt durch. Für verbindliche Ergebnisse persönliche Links oder
  Identität über rsvp-app nutzen (L8 Teil 2).
* **KI-Zusammenfassung** (Idee L40, seit 2026-11-02, `app/lib/survey-summary.ts`, Aufruf über `askAi` aus suite-kit):
  Unter jeder Freitext-Frage fasst „Mit KI zusammenfassen“ die Antworten zu höchstens 8 Themen zusammen - ein Überblick
  in ein bis drei Sätzen, je Thema Titel, ein Satz und die zugehörigen Antworten (aufklappbar). Die KI bekommt die
  Antworten nummeriert und ohne Kennungen und nennt je Thema nur Nummern; Anzahl und Zitate zeigt die Seite aus den
  echten Antworten, das Modell kann also nichts „zitieren“, was niemand geschrieben hat.
  * **Einschalten** je Fragebogen beim Anlegen oder unter „Bearbeiten“ (`Survey.aiSince`, Voreinstellung aus; ohne
    `OPENAI_API_KEY` gesperrt). Das Formular zeigt dann vor dem Ausfüllen einen Hinweis (Deutsch und Englisch). An
    OpenAI gehen nur Antworten, die **nach dem Einschalten** abgegeben oder geändert wurden, und zwar aus einem
    Formular, das **nach dem Einschalten geladen** wurde (Ladezeitpunkt aus dem signierten Formular-Token,
    `SurveyResponse.aiExcluded`) - alle anderen haben den Hinweis nie gesehen. Aus- und wieder Einschalten setzt den
    Zeitpunkt neu.
  * Erst ab 3 solchen Antworten, höchstens die neuesten 400 (je auf 600 Zeichen gekürzt); dazu nur Titel, Frage und
    Hinweis der Frage. OpenAI Responses API mit `store: false`, Modell `gpt-6-luna` (`OPENAI_MODEL`).
  * Ergebnis gespeichert (`SurveySummary`, eine je Frage) mit Zeitpunkt und Zahl der Antworten; „Neu zusammenfassen“
    erneuert es. Werden Abgaben gelöscht (einzeln, identische oder alle), fallen alle Zusammenfassungen des
    Fragebogens weg - Überblick und Beschreibungen könnten gelöschte Antworten wiedergeben.
  * Alle, die den Fragebogen verwalten (auch Freigaben); gedrosselt auf 20 je Konto und Stunde und 50 je Fragebogen und
    Tag (`summaryRules`). Getestet in `tests/e2e/survey-ai.spec.ts` gegen ein Test-Doppel (`tests/e2e/ai-server.ts`).

### Fragebogen für Gäste aus rsvp-app (Modus `RSVP`)

Idee L8 Teil 2: rsvp-app verweist bei einem Termin auf einen Fragebogen (Einstellungen → Verknüpfungen →
Feedback-Fragebogen), zeigt Gästen ab dem Ende "Feedback geben" und schickt den Link auf Wunsch per Mail und Push.
Wer darf, entscheidet rsvp-app (Zusage, die zählt; mit QR-Einlass nur Eingecheckte).

* Ausfüllen geht nur mit dem Nachweis, den rsvp-app bei jedem Klick frisch ausstellt (`?verify=`, beim Absenden als
  verstecktes Feld `verify` weitergereicht). Ohne gültigen Nachweis zeigt die Seite kein Formular, nur einen Hinweis -
  bewusst ohne Cookie-Ersatz. Ist der Nachweis beim Absenden abgelaufen, wird nichts gespeichert (`?hinweis=rsvp`).
* Format wie die übrigen Nachrichten mit rsvp-app (siehe "Token-Format"): `{ "typ": "survey-access", "aud":
  "<BASE_URL>", "surveyId": "<Survey.id>", "sub": "<Pseudonym>", "iat": ..., "exp": ... }`, höchstens 24 Stunden gültig (rsvp-app: 12),
  geprüft von `verifyRsvpSurveyToken` in `app/lib/rsvp-verification.ts`. `typ` und `surveyId` statt `pollId` halten
  die Nachrichtenarten auseinander: Ein Abstimmungs-Token öffnet keinen Fragebogen und umgekehrt.
* `sub` ist ein Pseudonym der Zusage (HMAC über Fragebogen und Antwort-ID in rsvp-app, base64url): kein Name, keine
  E-Mail. Es macht "eine Antwort pro Gast, änderbar" möglich, ohne dass hier jemand erkennbar ist.
* Die Verwaltung zeigt statt QR-Code und Einbetten den Hinweis, den Link in rsvp-app einzutragen.
* Getestet in `tests/e2e/survey-rsvp.spec.ts` (fremde, abgelaufene, zu lange gültige, unsignierte Nachweise und
  Abstimmungs-Tokens, jeweils mit Gegenprobe).

## Sitzungen (Versammlungen)

Idee L7 der Suite, Konzept: [docs/KONZEPT-SITZUNG.md](docs/KONZEPT-SITZUNG.md). Eine Sitzung (`Assembly`,
`/sitzung/neu`) bündelt schnelle Abstimmungen einer Versammlung. **Jede Funktion ist einzeln schaltbar**, es gibt
keinen Gesamtschalter:

* **Nur Anwesende stimmen ab** (`presenceRequired`, Standard an): Bei jeder Stimme fragt das Tool rsvp-app frisch,
  wer gerade eingecheckt ist (`POST <RSVP_APP_BASE_URL>/api/assembly/roster`, signiert, Antwort ebenfalls signiert,
  5 Sekunden zwischengespeichert für die Anzeige). Nicht erreichbar oder Termin ohne QR-Einlass = niemand darf
  (fail closed). Mit „Kommen und Gehen“ in rsvp-app verliert, wer geht, sofort das Stimmrecht und bekommt es beim
  erneuten Einchecken zurück. Aus: alle Mitglieder.
* **Beschlussfähig ab N Anwesenden** (`quorum`, leer = keine Anzeige): live in Verwaltung und Mitgliederansicht,
  beim Schließen jeder Abstimmung festgehalten (`Poll.assemblyPresent`, `assemblyQuorumMet`).
* **Rednerliste** (`speakerList`): Wortmeldung oder GO-Antrag (kommt zuerst) vom Handy, zurückziehen; die Leitung
  ruft auf und hakt ab. Nur wer abstimmen dürfte, kann sich melden.
* **Neue Abstimmungen geheim** (`secretDefault`): Vorauswahl, pro Abstimmung änderbar.
* **Mitglieder checken sich selbst ein und aus** (`selfCheckin`, Standard aus): Knopf „Einchecken“ bzw. „Ich gehe“ in
  der Mitgliederansicht (`POST <RSVP_APP_BASE_URL>/api/assembly/presence`, Nachricht `assembly-presence` mit dem
  Pseudonym des eigenen Mitglieds). Für Sitzungen ohne Einlass oder mit Online-Teilnahme - wer sich selbst eincheckt,
  darf auch ohne Scan abstimmen.

**Mitglieder** kommen nur über rsvp-app: Der Termin trägt den Link der Sitzung (`Event.assemblyUrl`); beim Speichern
meldet rsvp-app die Verknüpfung (`POST /api/rsvp-assembly`, Nachricht `assembly-link`). Die erste Meldung verknüpft,
danach nimmt die Sitzung nur noch diesen Termin an (andere: 409), bis der Owner die Verknüpfung löst (Mitglieder
werden dabei entfernt). Gäste mit Zusage öffnen „🗳️ Zur Sitzung“ und landen mit einem 15 Minuten gültigen Nachweis
(`assembly-access`: Pseudonym und Name, keine E-Mail) auf `/sitzung/<id>/beitreten`, das ein Cookie `assembly_<id>`
setzt (24 Stunden, nur der Hash in `AssemblyMember.tokenHash`). Ein Beitritt von einem anderen Gerät meldet das alte ab.

**Abstimmen** (`Poll.assemblyId`, Identität `ASSEMBLY`, nie in den normalen Einstellungen wählbar): „Neue Abstimmung“
in der Verwaltung mit Titel und Art (Ja/Nein/Enthaltung oder Wahl mit eigenen Optionen, wahlweise mehrere), sofort
offen, Ergebnis nach dem Schließen. **Mehrheiten** (Idee L33, Konzept Abschnitt 9): Für Ja/Nein/Enthaltung lässt sich
eine Regel wählen (Vorauswahl in den Einstellungen) - einfache Mehrheit, absolute Mehrheit oder zwei Drittel der
abgegebenen Stimmen, der Anwesenden oder der Mitglieder (Zahl aus den Einstellungen, sonst die Zusagen). Das Ergebnis
zeigt dann „angenommen“ oder „abgelehnt“ mit der Rechnung, bei fehlender Beschlussfähigkeit „kein Beschluss“ - in
Leitung, Mitgliederansicht, Tafel, CSV und im Protokoll des Zeitplans. Wahlen haben keine Regel. Bezugsgröße
„Anwesende“ bzw. „Mitglieder“ ist nie kleiner als die Zahl der abgegebenen Stimmen (wer abgestimmt hat, war da - sonst
gälte ein Antrag mit mehr Nein als Ja als angenommen, wenn danach Leute gehen); ist niemand eingecheckt, ist die
Mehrheit „nicht bestimmbar“. Hat die Sitzung ein Quorum und antwortet rsvp-app beim Schließen nicht, steht „kein
Beschluss (Beschlussfähigkeit nicht feststellbar)“ (`Poll.assemblyQuorum` hält das Quorum beim Schließen fest). Mitglieder stimmen direkt auf `/sitzung/<id>` ab, die Seite aktualisiert sich
selbst (`Assembly.version`, `/api/sitzung/<id>/stand`). **Geheim:** Schlüssel aus Cookie-Token und Abstimmung (wie
die geheime Wahl mit Stimmlinks), keine Zeitstempel; die Teilnahme steht in `AssemblyMember.votedPolls` (eine
Änderung der Zeile, keine neue Zeile - so verrät die Reihenfolge nichts). Wer danach von einem anderen Gerät
beitritt, kann weder ändern noch noch einmal abstimmen. **Namentlich:** Schlüssel ist das Mitglied, Name an der
Stimme. Die normale Abstimmungsseite und -verwaltung leiten auf die Sitzung um, die Abstimmungs-Actions lehnen
Sitzungs-Abstimmungen ab (`loadManageablePoll`).

**Sitzungsleitung** `/sitzung/<id>/verwalten` - ein Tab für Leitung, Protokoll und Beisitz (diese bekommen die Sitzung
über „Gemeinsam leiten“, `AssemblyAccess`): oben Anwesend, beschlussfähig, beigetreten. Links die **Tagesordnung**
(Live-Steuerung des Zeitplans eingebettet, siehe unten) und die **Anwesenheit**: alle Zusagen aus rsvp-app mit Namen,
Suche und Filter, je ein Knopf zum Ein- und Auschecken ohne Scan (`POST <RSVP_APP_BASE_URL>/api/assembly/attendance`
bzw. `/api/assembly/presence`, signiert; die Liste wird nur angezeigt, nie gespeichert). Rechts Neue Abstimmung,
offene mit Zahl der Stimmen und „Schließen“, Rednerliste, Ergebnisse mit **CSV der Beschlüsse** (Zeit, Abstimmung,
Art, Option, Stimmen, Abgestimmt, Anwesend, Beschlussfähig, bei namentlichen die Namen). Darunter eingeklappt die
Einrichtung: Verknüpfung, Zeitplan, Tafel, Einstellungen, gemeinsam leiten, Sitzung beenden (schließt offene
Abstimmungen mit), löschen. Die Übersicht „Abstimmungen“ zeigt Sitzungen statt ihrer einzelnen Abstimmungen.

**Tafel** `/sitzung/<id>/tafel?k=…` für Beamer, Gästemonitor und Gäste ohne Stimmrecht, ohne Anmeldung: Tagesordnung,
Durchsage, Beschlussfähigkeit, laufende Abstimmungen mit der Zahl der Stimmen (kein Zwischenstand), das letzte Ergebnis
mit Balken und - bei namentlichen Abstimmungen - Namen, frühere Ergebnisse kurz, Rednerliste. Den Link
(`Assembly.boardKey`, zufällig) erzeugt die Sitzungsleitung unter „Einrichtung → Tafel“; neu erzeugen macht den alten
ungültig, abschalten entfernt ihn. Kein Referer, kein Cache, kein Index.

**Zeitplan** (braucht `ZEITPLAN_BASE_URL`, sonst fehlt der Abschnitt): Die Sitzung kennt den Link der Gästeansicht bzw.
Tafel eines Ablaufs (Tagesordnung für Mitgliederansicht, Tafel und Sitzungsleitung, gelesen über den öffentlichen
Polling-Endpunkt `<Zeitplan>/api/view/<slug>?k=…`, 5 Sekunden zwischengespeichert, nichts gespeichert) und den Link der
Live-Steuerung (`<Zeitplan>/admin/events/<id>/live`), die in der Sitzungsleitung als iFrame erscheint. Dafür muss der
Zeitplan die Adresse dieses Tools in seinem `LIVE_EMBED_ORIGINS` erlauben; bedienen kann sie, wer im Zeitplan
angemeldet ist und das Event steuern darf (klappt eingebettet, weil alle Tools unter derselben Website laufen).

**Live-Ticker** (braucht `TICKER_BASE_URL`, zum Melden zusätzlich `TICKER_SECRET`; sonst fehlt der Abschnitt bzw. das
Feld): Unter „Einrichtung → Live-Ticker“ trägt die Sitzungsleitung bis zu fünf Ticker ein (Link aus deren Verwaltung,
`<Ticker>/admin/ticker/<id>`); der Ticker trägt umgekehrt unter „Quellen“ den Link dieser Sitzungsleitung ein. Erst
wenn beide Seiten eingetragen sind, nimmt er etwas an. Gemeldet wird über den Vertrag `ticker-event` aus suite-kit
(`app/lib/ticker.ts`, nach der Antwort in `after()`, 5 Sekunden, ohne Wiederholung):

| Wann | Art | Daten |
| --- | --- | --- |
| Abstimmung gestartet | `vote-opened` | Titel, geheim ja/nein |
| Abstimmung geschlossen (einzeln oder mit „Sitzung beenden“) | `vote-closed` | Titel, **Summen je Option**, Abstimmende, Mehrheitsregel und Ergebnis |
| Beschlussfähigkeit wechselt | `quorum` | anwesend, nötig, beschlussfähig ja/nein |
| Abstimmung gelöscht | `retract` | nimmt Beginn und Ergebnis im Ticker zurück |

Namen gehen nie hinaus, auch nicht bei namentlichen Abstimmungen - ein Ticker ist öffentlich und dauerhaft. Die
Beschlussfähigkeit meldet rsvp-app nicht von sich aus; jede Ansicht, die die Anwesenheit ohnehin abfragt
(Sitzungsleitung, Mitglieder, Tafel), vergleicht den Stand mit `Assembly.tickerQuorumMet` und meldet einen Wechsel
genau einmal. Der erste Stand wird nur gemeldet, wenn die Sitzung schon beschlussfähig ist.

Dazu optional ein **Link des Tickers für die Tafel** (seine Adresse oder sein Tafel-Link): Die Tafel zeigt dann eine
Spalte „Ticker“ mit den drei neuesten Beiträgen als schlichten Text, gelesen über den Polling-Endpunkt des Tickers
(`<Ticker>/api/view/<slug>?k=…`, 5 Sekunden zwischengespeichert, nichts gespeichert). Die Tafel nutzt Uhr und Wake Lock
aus `suite-kit/ui` (`BoardClock`, `useWakeLock`): Beamer und Saal-Bildschirm bleiben an.

**Protokoll im Zeitplan-Rückblick:** Gibt der verknüpfte Termin in rsvp-app die Beschlüsse frei, fragt rsvp-app sie
beim Öffnen des Rückblicks im Zeitplan hier ab (`POST /api/assembly/decisions`, Nachricht `assembly-decisions`, Antwort
`assembly-decisions-result`, beides signiert) - beantwortet nur für den Termin, mit dem die Sitzung verknüpft ist. Es
gehen nur geschlossene Abstimmungen heraus: Titel, geheim oder namentlich, Zeitpunkt von Start und Schließen,
Abstimmende, Anwesende, beschlussfähig und die Stimmen je Option, Namen nur bei namentlichen Abstimmungen (wie in den
Ergebnissen der Sitzung). Der Zeitplan zeigt jeden Beschluss beim Tagesordnungspunkt, in dem er geschlossen wurde.

## Ergebnis-Meldung an rsvp-app

Schließt sich eine Abstimmung mit gesetztem `Poll.rsvpEventId` (der gebundene Termin,
siehe "Bindung an einen Termin" oben), wird das Ergebnis aktiv an rsvp-app
gemeldet (`app/lib/rsvp-notify.ts`, `notifyRsvpAppOfResult`) - sowohl beim manuellen
Schließen (`closePoll`) als auch beim automatischen Schließen-Cronjob (siehe unten).
Gewinner = alle Optionen mit der höchsten Stimmenzahl (kann mehrere bei Gleichstand
sein, oder keine bei 0 Stimmen). Best-effort mit 5s-Timeout - ein nicht erreichbares
rsvp-app verhindert nie das Schließen der Abstimmung selbst. Ist die Mindestbeteiligung
Ist das Ergebnis auf "nur Verwaltung" gestellt, unterbleibt die Meldung. Zusätzliche Felder der
Meldung: `quorumMet` (false = Mindestbeteiligung verfehlt, dann ohne Gewinner - rsvp-app zeigt
"nicht beschlussfähig") und `unit` (`votes` bei Auswahl, sonst `points` - die Zahl ist dann die
Wertung, rsvp-app schreibt "Punkte"). rsvp-app-Versionen ohne diese Felder ignorieren sie; bei einem
Update daher zuerst rsvp-app aktualisieren.

## Terminabstimmung: Termin festlegen und an rsvp-app übergeben

Bei Abstimmungen mit Terminoptionen (Tage oder Termine mit Uhrzeit) und "Termin festlegen"
(`Poll.confirmDate`, beim Anlegen vorausgewählt) endet die Abstimmung mit einer Festlegung -
**nie vollautomatisch** (`app/lib/final-date.ts`):

1. **Nach dem Ende** (manuell oder per Cron) bekommt das besitzende Konto die Bitte, den Termin zu
   bestätigen bzw. bei Gleichstand zu entscheiden - als Push, wenn ein Gerät Mitteilungen an hat,
   sonst als Mail. Sie ersetzt dann die normale Ergebnis-Mitteilung.
2. **Auf der Verwaltungsseite** (Owner, Admin, Moderator:innen): bei eindeutigem Ergebnis "Termin
   bestätigen", bei Gleichstand eine Auswahl nur unter den gleichauf liegenden. Bei Tagen ohne
   Uhrzeit kommt die Uhrzeit dazu. Vorher zeigt die Seite, was in rsvp-app passiert und wie viele
   Abstimmende erreichbar sind. `confirmPollDate` prüft alles serverseitig und legt nur einmal fest
   (bedingtes Update auf `finalizedAt`).
3. **Übergabe an rsvp-app** (`app/lib/rsvp-date.ts`, braucht `RSVP_APP_BASE_URL` und
   `RSVP_VERIFICATION_SECRET`): Events dort, deren Abstimmungslink auf genau diese Abstimmung zeigt,
   deren Datum noch offen ist ("Datum noch offen" in rsvp-app) und die **die Besitzerin bestätigt
   hat**, übernehmen den Termin, und rsvp-app benachrichtigt deren Zusagende. Bestätigt sind der
   gebundene Termin, Events, die sie beim Festlegen ankreuzt („Das ist unser Event“), und Events, die
   dort ihrem verknüpften Konto gehören (V-02). Alle anderen bleiben unverändert, ihr Link geht an
   niemanden. Gibt es kein bestätigtes, kann rsvp-app ein neues Event anlegen - auch wenn fremde Events
   auf die Abstimmung zeigen, aber nur für den Owner der Abstimmung und nur, wenn dessen Konto über den
   Suite-Verbund mit einem rsvp-app-Konto verknüpft ist (dann Häkchen "neues Event anlegen", gehört
   dort diesem Konto).
   Ist rsvp-app nicht erreichbar, wird trotzdem festgelegt; die Übergabe lässt sich danach
   wiederholen (ohne erneute Benachrichtigung).
4. **Benachrichtigung der Abstimmenden** mit dem Termin (und ggf. dem Link zum rsvp-app-Event):
   Konten per Push auf Geräten mit Mitteilungen, sonst per Mail; bestätigte Adressen (`EMAIL`) und
   Stimmlinks mit Adresse (`LINK`, auch bei geheimer Wahl) per Mail; über rsvp-app Abstimmende
   (`RSVP`) benachrichtigt rsvp-app selbst, sofern eines seiner Events den Termin übernommen hat.
   Bei "Offen für alle" ist niemand erreichbar - die Seite sagt das. **Push nur mit Konto.**
5. **Keine Doppel-Benachrichtigungen:** rsvp-app bekommt SHA-256-Hashes der Adressen, die dieses Tool
   selbst benachrichtigt, und lässt diese Gäste aus.

Die öffentliche Abstimmungsseite zeigt danach "Termin steht fest" (mit Link zum rsvp-app-Event).
Vertrag (`POST <RSVP_APP_BASE_URL>/api/poll-date`, Body = signierter Token wie beim "Token-Format"
oben, 5 Minuten gültig; `aud`, `iat` und `exp` ergänzt das Format):

* `{ typ: "poll-date-status", pollId, owner: { toolUserId, rsvpUserId|null }, eventIds: [id] }` → `{ ok, events: [{ id, title, datePending, trusted }], canCreate }`
* `{ typ: "poll-date-set", pollId, pollTitle, startsAt (ISO), owner, create, skipEmailHashes: [sha256-hex], eventIds: [id] }` → `{ ok, updated: [{ id, title, url, trusted }], created: { id, title, url, adminUrl } | null, unchanged: [{ id, title }], ignored: [{ id, title }] }`

`eventIds` sind die bestätigten Events (gebundener Termin und angekreuzte, höchstens 20); `trusted` sagt, ob ein Event
bestätigt oder ein eigenes ist. `updated` und `unchanged` enthalten nur solche, `ignored` die übrigen.

`rsvpUserId` ist die Konto-ID in rsvp-app aus einer Verbund-Verknüpfung hier (`ExternalIdentity` mit
rsvp-app als Anbieter); rsvp-app prüft außerdem seine eigene Verknüpfung in Gegenrichtung. Beide Seiten
sind gegen Test-Doppel getestet (`tests/e2e/final-date.spec.ts` hier, `tests/e2e/poll-date.spec.ts`
in rsvp-app) und wurden einmal gemeinsam gegeneinander laufen gelassen.

## Automatisches Schließen (Cronjob / Uptime Kuma)

Damit eine Abstimmung mit gesetztem `closesAt` auch dann geschlossen wird (und damit
die Ergebnis-Meldung oben auslöst), wenn niemand manuell "Schließen" klickt, muss der
folgende Endpoint regelmäßig (z.B. alle 15 Minuten) über einen Dienst wie Uptime Kuma
aufgerufen werden - gleiches Muster wie rsvp-apps `/api/cron/reminders`:

`GET https://vote.deine-domain.de/api/cron/close-expired-polls?secret=DeinSehrGeheimesPasswort123`

## Als App installieren (PWA)

Das Tool ist eine Progressive Web App: Im Browser (Chrome/Edge/Android: "Installieren" bzw. Button "Als App installieren"
auf der Startseite; iPhone/iPad: Safari → Teilen → "Zum Home-Bildschirm") lässt es sich mit eigenem Symbol und ohne
Browserleiste starten. Das Abstimmen selbst braucht das nicht - jeder Abstimmungslink funktioniert weiter im Browser.

* **Manifest** (`app/manifest.ts`): Name, Farben, Icons (auch maskierbar für Android), Shortcuts zu "Meine Abstimmungen" und
  "Neue Abstimmung". Icons: `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`, `public/icons/`.
* **Service Worker** (`public/sw.js`) ist bewusst minimal: Er macht die App installierbar und zeigt ohne Verbindung eine
  Offline-Seite (`public/offline.html`). **Es wird nichts Persönliches zwischengespeichert** - Navigationen gehen immer ans
  Netz, Server Actions, `/api/*` und fremde Herkunft fasst er nicht an; im Cache liegt nur die statische Offline-Seite. So
  bleibt nach dem Abmelden auf einem geteilten Gerät nichts lesbar zurück. Ändert sich `offline.html`, `VERSION` in `sw.js`
  erhöhen.
* `sw.js` wird nie zwischengespeichert (Header in `next.config.ts`), damit Änderungen sofort ankommen - das gilt auch für
  Cloudflare/Proxys davor. Registriert wird der Worker nur in der Produktion (`app/ui/pwa-register.tsx`).
* Es gibt bewusst **kein Offline-Abstimmen**. Push-Mitteilungen siehe unten.

## Push-Mitteilungen (optional)

Konten können unter "Mein Konto" Mitteilungen auf einem Gerät einschalten - für "deine Abstimmung
ist beendet" (zusammen mit der Ergebnis-Mail, Schalter `Poll.notifyOwnerOnClose`), "Termin
bestätigen/entscheiden" und "Termin steht fest" (Terminabstimmung).
Das löst die frühere Entscheidung "keine Push-Benachrichtigungen" ab und ist die Grundlage für
die geplante Terminabstimmung mit rsvp-app (`TODO.md`).

* **Konfiguration:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (siehe
  `.env.example`), Schlüssel erzeugen mit `node scripts/generate-vapid-keys.js`. Ohne sie gibt
  es keinen Bereich "Mitteilungen" und keinen Versand. Ein Schlüsselwechsel macht alle Abos
  ungültig - danach muss jedes Gerät Mitteilungen neu einschalten.
* **Ohne Zusatzpaket** (`app/lib/push.ts`, bewusst an einer Stelle auditierbar): VAPID nach
  RFC 8292 (ES256-JWT mit `node:crypto`), Inhalt Ende-zu-Ende verschlüsselt nach RFC 8291
  (`aes128gcm`) - der Push-Dienst des Browser-Herstellers sieht nur Empfänger und Größe.
* **Abo pro Gerät und Sitzung** (`PushSubscription`, hängt per Cascade an der `Session`):
  Abmelden, Ablauf der Sitzung oder ein neuer Login ohne erneutes Öffnen von "Mein Konto"
  beenden die Mitteilungen dieses Geräts - wichtig auf geteilten Geräten. Beim Öffnen von "Mein
  Konto" wird ein im Browser noch vorhandenes Abo an die aktuelle Sitzung gebunden. Abos, die der
  Push-Dienst als erloschen meldet (404/410), werden gelöscht.
* **Nur bekannte Push-Dienste:** Gespeichert werden nur Endpoints von Google (FCM), Mozilla,
  Apple und Microsoft (`validPushSubscription` aus `suite-kit/web`, für alle Tools gleich) - der
  Server schickt später Anfragen dorthin, eine beliebige Adresse wäre eine SSRF-Lücke. Kommt ein
  neuer Browser-Push-Dienst dazu, in suite-kit ergänzen.
* **Service Worker** (`public/sw.js`): zeigt Mitteilungen an und öffnet beim Antippen die
  mitgeschickte Adresse - nur auf dieser Herkunft.
* iPhone/iPad: Push nur, wenn das Tool als App installiert ist (iOS 16.4+).
* Mitteilungen an Abstimmende gibt es nur mit Konto (Terminabstimmung, siehe dort) - Abstimmende
  ohne Konto bekommen Mails.

## Automatische Löschung (Löschfristen)

Gleiche Fristen wie in rsvp-app (Speicherbegrenzung, Art. 5 Abs. 1 lit. e DSGVO; siehe auch
die Datenschutzerklärung, Punkt 11). Ein weiterer Cronjob-Endpoint, den Uptime Kuma
**einmal täglich** aufrufen muss - ohne diesen Monitor wird nichts gelöscht:

`GET https://vote.deine-domain.de/api/cron/cleanup?secret=DeinSehrGeheimesPasswort123`

* **Abstimmungen** samt Optionen, Stimmen, Stimmlinks, bestätigten Adressen und Freigaben: 18 Monate nachdem sie zu Ende
  gingen (Schließzeitpunkt; sonst das automatische Schließdatum; eine nie geschlossene
  Abstimmung ohne Frist zählt ab Anlage).
* **Konten:** 2 Jahre ohne Anmeldung (`User.lastLoginAt`, wird bei jedem Login gesetzt, auch
  über ein verbundenes Tool). **Konten mit Admin-Rolle sind ausgenommen**, ebenso Konten, denen noch
  eine Abstimmung, Live-Runde oder ein Fragebogen gehört.
* **Teilnehmendenkonten aus dem Verbund** (`Participant`): 2 Jahre ohne Anmeldung, Stimmen bleiben ohne Namen.
* **Live-Runden** samt Teilnehmenden und Antworten: 18 Monate nach dem Beenden (sonst nach der letzten
  Änderung). PINs von Runden, an denen sich 24 Stunden nichts getan hat, werden freigegeben.
* **Fragebögen** samt Fragen und Antworten: 18 Monate nach dem Ende (geschlossen, sonst Schließdatum, sonst die
  letzte Änderung am Fragebogen).
* **Sitzungen (Versammlungen)** samt Mitgliedern, Rednerliste und allen ihren Abstimmungen: 18 Monate nach dem
  Beenden (sonst nach dem Anlegen). Konten, denen noch eine Sitzung gehört, bleiben.
* Außerdem abgelaufene Sitzungen, Einladungs-/Reset-Links, veraltete Drossel-Zähler und nie
  bestätigte E-Mail-Anfragen (Modus `EMAIL`) nach Ablauf ihres Links.

## Auskunft und Löschung zu einer Adresse

Auf dem Server, ohne Endpunkt im Netz (Idee Q8, Regeln in `suite-kit/docs/KONVENTIONEN.md` „Datenschutz“):

```bash
docker compose exec -T abstimmungstool node auskunft.js anna@example.org                   # alles zur Adresse als JSON
docker compose exec -T abstimmungstool node auskunft.js anna@example.org --loeschen        # Probe: was würde gelöscht
docker compose exec -T abstimmungstool node auskunft.js anna@example.org --loeschen --ja   # löschen
```

Für alle Tools auf einmal: `suite-kit/scripts/auskunft.sh <adresse> [--loeschen [--ja]]` (je Tool eine Datei in
`~/auskunft/`). Gefunden wird ohne Groß-/Kleinschreibung; Tokens, Hashes und Push-Schlüssel stehen nie in der Ausgabe.
Verwaltungskonten löscht das Skript nie (daran hängen Inhalte), es nennt sie in den Hinweisen.

Findet Verwaltungskonto, Stimmen mit der Adresse als Schlüssel (Modus EMAIL und RSVP), Stimmen über einen Stimmlink mit dieser Adresse und Stimmen des Verwaltungskontos (Modus Konto), Bestätigungen, Stimmlinks, Freigabelisten und alte Verwaltungslinks. Geheime Stimmen sind niemandem zuzuordnen und fehlen. Löschen anonymisiert Stimmen (Ergebnisse bleiben; Stimmen über Stimmlink und Konto verlieren den Namen, der Schlüssel bleibt, damit nicht ein zweites Mal abgestimmt werden kann), löscht Bestätigungen und entfernt Adresse und Bezeichnung aus Stimmlinks, die Adresse aus Freigabelisten (nie leer - sonst dürfte jede Adresse) und Verwaltungslinks.

## Setup

```bash
npm install
cp .env.example .env   # Werte eintragen, siehe Kommentare in der Datei
npx prisma generate
node scripts/migrate-db.js   # Datenumzüge, siehe unten - auf einer neuen Datenbank ohne Wirkung
npx prisma db push
node create-user.js deine-email@domain.de ADMIN   # erstes Konto, siehe "Konten"
npm run dev             # Port 3600, siehe package.json
```

Es gibt keinen `migrations`-Ordner - wie bei rsvp-app ausschließlich per
`npx prisma db push` synchronisiert. Was `db push` nicht verlustfrei kann (Spalten mit
Daten ersetzen), erledigt vorher `scripts/migrate-db.js`: Jeder Umzug prüft selbst, ob er
nötig ist, legt vor einer Änderung eine Sicherung der Datenbankdatei daneben
(`<datei>.vor-umzug-<zeit>`) und läuft in einer Transaktion. Das Skript läuft deshalb vor
**jedem** `db push` - im Container automatisch beim Start (siehe `Dockerfile`). Schlägt es
fehl, startet der Container nicht; dann **nicht** mit `db push --accept-data-loss`
weitermachen, sondern den Fehler ansehen.

* Umzug 1 (2026-09-30): `Vote.voterToken`/`verifiedEmail` → `identityKind`/`voterKey`/
  `voterName`, `Poll.requireRsvpVerification` → `Poll.voterIdentity` (siehe "Identität
  der Abstimmenden").

## Tests

Unit-Tests mit Vitest (`tests/unit/`, reine Logik aus `app/lib`, z.B. das Nachrichtenformat mit rsvp-app samt festen
Prüfnachrichten) und End-to-End-Tests mit Playwright (`tests/e2e/`):

```bash
npm test                          # Unit-Tests
npx playwright install chromium   # einmalig
npm run test:e2e
```

**Barrierefreiheit** (Idee Q11): `tests/e2e/a11y.spec.ts` prüft die wichtigsten Seiten für Gäste und Verwaltung mit
axe (`@axe-core/playwright`) nach WCAG 2.1 A/AA, hell und dunkel; jeder Befund lässt den Test scheitern. `tests/e2e/auskunft.spec.ts` prüft `auskunft.js`.

Abgedeckt sind der Konten-Verbund (`suite.spec.ts`; Teilnehmendenkonten: `participant.spec.ts`), die Stimmabgabe samt
Identitätsmodi (`voting.spec.ts`; rsvp-app spielen die Tests dort selbst, indem sie
Klick-Tokens und Webhooks mit einem Test-Secret signieren), die Hürden
(`hurdles.spec.ts`), die persönlichen Stimmlinks (`links.spec.ts`), die
E-Mail-Bestätigung samt Mailversand (`email.spec.ts`), Export, Duplizieren, Ergebnis-Mail,
Auto-Schließen und Quorum (`comfort.spec.ts`) und die Terminabstimmung samt Übergabe an rsvp-app
(`final-date.spec.ts`; rsvp-app spielt dort `tests/e2e/rsvp-server.ts`, Port 2642) und die Live-Runden
(`live.spec.ts`: Leinwand und mehrere Handys als eigene Browser-Kontexte im Gleichtakt, Punkte,
Zeitablauf, Entfernen, Berechtigungen; `live-extras.spec.ts`: Mehrfachauswahl, Schätzfrage, Wortwolke,
Teilen, CSV-Export, Bilder; `live-tools.spec.ts`: Duplizieren, Fragen aus Text und von der KI, Ton, Team-Modus; `live-golf.spec.ts`: Minigolf samt Anonymität; `live-suggestions.spec.ts`: Warteliste), die Fragebögen (`survey.spec.ts`: Anlegen, anonym und einmal pro Gerät ausfüllen,
Pflicht und Höchstzahl, Raster am Handy und am Desktop, Auswertung und CSV, Sperre der Fragen, Header und Einbetten in andere Websites - die
einbettenden Seiten liefern kleine Server auf `localhost:3697-3699` aus) und die Oberfläche der Verwaltung (`admin-ui.spec.ts`: Vorlagen beim Anlegen, Übersicht,
Reiter samt Token bei Alt-Abstimmungen, Einstellungen, Freigaben, Konto-Menü). Mails fängt ein kleiner
Test-Mailserver ab (`tests/e2e/mail-server.ts`, Port 2525, ohne TLS/Anmeldung), der jede Mail
nach `.e2e/mails.jsonl` schreibt. Push-Mitteilungen (`push.spec.ts`) gehen an einen Test-Push-Dienst
(`tests/e2e/push-server.ts`, Port 2641), die KI-Zusammenfassung (`survey-ai.spec.ts`) und die KI-Fragen (`live-tools.spec.ts`) an ein Test-Doppel der OpenAI-API (`tests/e2e/ai-server.ts`, Port 2645); die Sicherheits-Header prüft `headers.spec.ts`; der Push-Test prüft die VAPID-Signatur und entschlüsselt den
Inhalt mit einer unabhängigen RFC-8291-Implementierung (Dev-Paket `http_ece`). Nicht automatisch
getestet ist das Einschalten im Browser selbst: Headless-Chromium meldet Mitteilungen immer als
verweigert.

**Sicherheitsprüfung November 2026:** [docs/AUDIT-2026-11.md](docs/AUDIT-2026-11.md) - 12 Funde (6 mittel, 5 niedrig,
1 Hinweis), am 2026-11-14 behoben. Je Fund ein Test mit der Kennung V-01 … im Titel in
`tests/e2e/audit-2026-11.spec.ts` und `tests/unit/audit-2026-11.test.ts`; sie waren vor der Behebung rot und bleiben
als Regressionstests. Die Vertragsteile von V-01 b und V-02 kamen am 2026-11-15 zusammen mit rsvp-app dazu
(`poll-link`, `eventIds`); Häkchenliste in `TODO.md`.

Der Lauf baut die App frisch (`next build`) und startet sie auf `127.0.0.1:3601` mit einer
eigenen Datenbank (`prisma/test.db`, wird bei jedem Lauf neu angelegt) - nie gegen die
Entwicklungs- oder Produktivdatenbank. Werte aus einer lokalen `.env`, die den Lauf
beeinflussen könnten (Mailversand, Verbund, rsvp-app), setzt `playwright.config.ts` leer.
Die anderen Tools der Suite spielen kleine Test-Doppel (`tests/e2e/suite-server.ts`, Ports
2628/2629 auf `localhost`).

## Deployment

Docker Compose, gleiches Prinzip wie rsvp-app:

```bash
docker compose up -d --build
```

Beim Bauen holt `npm` das gemeinsame Paket `suite-kit` direkt von GitHub - das Dockerfile
installiert dafür `git`. Das Image (`node:22-alpine`) installiert mit `npm ci` exakt nach `package-lock.json`, baut
und läuft als unprivilegierter Nutzer `node` (UID 1000), wie alle Tools der Suite. `./data` wird für die
SQLite-Datenbank gemountet und muss deshalb UID 1000 gehören (einmalig:
`docker run --rm --user root -v "$PWD/data:/d" --entrypoint chown abstimmungstool-abstimmungstool -R 1000:1000 /d`).
Beim Start läuft zuerst `scripts/migrate-db.js` (Sicherung landet ebenfalls in `./data`), dann
`prisma db push --skip-generate` (der Client ist schon beim Build erzeugt). Vor einem Update mit Datenumzug trotzdem
selbst eine Sicherung ziehen. Port 3006 ist in `docker-compose.yml` voreingestellt und nur an `127.0.0.1` gebunden
(der Cloudflare-Tunnel verbindet sich über localhost); Uptime Kuma prüft die Erreichbarkeit intern über das Netz
`proxy_net` (`http://abstimmungstool:3000`).
