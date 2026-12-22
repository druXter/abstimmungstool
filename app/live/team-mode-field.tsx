import { hintClass } from '../ui/kit'

/** Häkchen „Team-Modus“ beim Anlegen und Bearbeiten einer Live-Runde (LiveSession.teamMode). */
export default function TeamModeField({ checked = false }: { checked?: boolean }) {
  return (
    <div>
      <label className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-200 cursor-pointer">
        <input type="checkbox" name="teamMode" defaultChecked={checked} className="h-4 w-4" />
        Team-Modus: ein Handy pro Team
      </label>
      <p className={hintClass}>
        Mehrere spielen zusammen an einem Handy: Statt eines Spitznamens gibt es einen Teamnamen, und jedes Team kann eintragen,
        wer mitspielt. Punkte zählen für das Team.
      </p>
    </div>
  )
}
