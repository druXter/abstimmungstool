// app/auth-actions.ts
'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { sanitizeNextPath } from 'suite-kit'
import type { Role } from '@prisma/client'
import { prisma } from './lib/prisma'
import { voterKey } from './lib/voter-identity'
import { baseUrl } from './lib/base-url'
import { formPassword, formString, normalizeEmail } from './lib/form'
import { hashPassword, validatePassword, verifyAgainstDummy, verifyPassword } from './lib/password'
import {
  INVITE_LINK_COOKIE, SESSION_COOKIE, cookieOptions, createSession, destroySession, generateToken, hashToken, requireUser
} from './lib/auth'
import {
  clearFailures, clientIp, firstPasswordRule, loginRules, passwordChangeRule, refund, reserve, resetRules
} from './lib/throttle'
import { sendInviteEmail, sendFirstPasswordEmail, sendPasswordResetEmail } from './lib/mail'
import { destroyParticipantSession } from './lib/participant'

const INVITE_VALID_MS = 7 * 24 * 60 * 60 * 1000
const RESET_VALID_MS = 60 * 60 * 1000
const ROLES: Role[] = ['ADMIN', 'CREATOR', 'MODERATOR']

/**
 * Meldet mit E-Mail und Passwort an. Sicherheitsverhalten, das hier bewusst so ist:
 * - Drosselung nach IP UND nach Ziel-E-Mail (siehe app/lib/throttle.ts). Der Versuch wird
 *   VOR der Passwortprüfung atomar reserviert - so lässt sich das Limit auch mit vielen
 *   gleichzeitigen Anfragen nicht umgehen, und ein gesperrter Versuch kostet keine Rechenlast.
 * - Bei unbekannter E-Mail (oder Konto ohne Passwort) wird trotzdem eine gleich teure
 *   Prüfung gegen einen Wegwerf-Hash gerechnet und dieselbe Fehlermeldung gezeigt, damit
 *   weder Antwortzeit noch Text verraten, welche Adressen ein Konto haben.
 * - Nach dem Login gilt immer eine NEUE Session (siehe createSession).
 */
export async function loginUser(formData: FormData) {
  const email = formString(formData, 'email', 254).toLowerCase()
  const password = formPassword(formData, 'password')
  const next = sanitizeNextPath(formString(formData, 'next', 1000), '/meine-abstimmungen')
  const nextParam = `&next=${encodeURIComponent(next)}`

  const rules = loginRules(await clientIp(), email)
  if (!(await reserve([...rules.ip, rules.email]))) {
    redirect(`/anmelden?error=locked${nextParam}`)
  }

  const user = email
    ? await prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } })
    : null

  let userId: string | null = null
  if (user?.passwordHash) {
    const check = await verifyPassword(password, user.passwordHash)
    if (check.ok) {
      userId = user.id
      if (check.needsRehash) {
        await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } })
      }
    }
  } else {
    await verifyAgainstDummy(password)
  }

  // Fehlversuch: der Versuch ist bereits mitgezählt (reserve), hier bleibt nur die Meldung.
  if (!userId) redirect(`/anmelden?error=1${nextParam}`)

  // Erfolg: Der Versuch wird zurückgegeben (IP-Zähler) bzw. der Zähler zurückgesetzt (E-Mail).
  await refund(rules.ip)
  await clearFailures([rules.email])
  await createSession(userId)

  // Geht der Login im Anbieter-Ablauf für ein anderes Tool weiter, braucht es einen echten
  // Seitenwechsel statt eines Client-Router-Übergangs (siehe app/anmelden/weiter).
  if (next.startsWith('/api/suite/authorize?')) redirect(`/anmelden/weiter?to=${encodeURIComponent(next)}`)
  redirect(next)
}

export async function logoutUser() {
  await destroySession()
  redirect('/')
}

/** Abmelden eines Teilnehmendenkontos (app/lib/participant.ts) - zurück auf die Abstimmung, von der aus es ging. */
export async function logoutParticipant(formData: FormData) {
  await destroyParticipantSession()
  redirect(sanitizeNextPath(formString(formData, 'next', 200), '/'))
}

/**
 * Fordert einen Passwort-Reset per Mail an. Antwortet IMMER gleich (Weiterleitung auf
 * ?sent=1), egal ob die Adresse existiert, gedrosselt wurde oder zu einem Admin gehört.
 * Ausgenommen sind Admin-Konten: Wer ein Admin-Postfach übernimmt, soll dadurch nicht
 * automatisch volle Rechte bekommen - dort bleibt ein Reset nur per Server-Zugriff
 * (create-user.js) möglich, gleiche Regel wie in rsvp-app. Rein föderierte Konten haben
 * kein Passwort und melden sich beim Anbieter an; sie bekommen keinen Reset-Link (ein erstes
 * Passwort legen sie angemeldet fest, siehe requestFirstPassword).
 */
export async function requestPasswordReset(formData: FormData) {
  const email = formString(formData, 'email', 254).toLowerCase()

  if (email) {
    // Jede Anfrage zählt (reserve), auch für unbekannte Adressen - sonst ließe sich über die
    // Drosselung erkennen, welche Adressen ein Konto haben.
    if (await reserve(resetRules(await clientIp(), email))) {
      const user = await prisma.user.findUnique({ where: { email } })
      if (user && user.passwordHash && user.role !== 'ADMIN') {
        const token = generateToken()
        await prisma.user.update({
          where: { id: user.id },
          data: { resetTokenHash: hashToken(token), resetTokenExpiresAt: new Date(Date.now() + RESET_VALID_MS) }
        })
        // Nicht abwarten: Sonst wäre die Antwort bei existierender Adresse merklich langsamer.
        void sendPasswordResetEmail(user.email, `${baseUrl()}/passwort-zuruecksetzen?token=${token}`)
      }
    }
  }

  redirect('/passwort-vergessen?sent=1')
}

/**
 * Setzt mit einem gültigen Einmal-Link ein Passwort - für Passwort-Reset UND für die
 * Einladung eines neuen Kontos. Macht den Link unbrauchbar und beendet alle bestehenden
 * Sitzungen des Kontos (falls das alte Passwort in fremde Hände geraten war).
 */
export async function resetPassword(formData: FormData) {
  const token = formString(formData, 'token', 200)
  const password = formPassword(formData, 'password')
  const confirm = formPassword(formData, 'passwordConfirm')

  const user = token
    ? await prisma.user.findUnique({ where: { resetTokenHash: hashToken(token) } })
    : null
  if (!user || !user.resetTokenExpiresAt || user.resetTokenExpiresAt < new Date()) {
    redirect('/passwort-zuruecksetzen?error=invalid')
  }

  const back = `/passwort-zuruecksetzen?token=${encodeURIComponent(token)}`
  if (password !== confirm) redirect(`${back}&error=mismatch`)
  if (validatePassword(password, user.email)) redirect(`${back}&error=weak`)

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password), resetTokenHash: null, resetTokenExpiresAt: null }
  })
  await prisma.session.deleteMany({ where: { userId: user.id } })

  redirect('/anmelden?reset=1')
}

/**
 * Ändert das Passwort des eingeloggten Kontos - verlangt das aktuelle Passwort, damit
 * eine gekaperte Sitzung allein nicht reicht, und drosselt dessen Abfrage. Beendet alle
 * ANDEREN Sitzungen, die aktuelle bleibt bestehen.
 */
export async function changePassword(formData: FormData) {
  const user = await requireUser('/konto')

  const rule = passwordChangeRule(user.id)
  if (!(await reserve([rule]))) redirect('/konto?error=locked')

  const record = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } })
  if (!record?.passwordHash) redirect('/konto?error=nopassword')

  const check = await verifyPassword(formPassword(formData, 'currentPassword'), record.passwordHash)
  if (!check.ok) redirect('/konto?error=wrongpassword') // bereits mitgezählt (reserve)

  const newPassword = formPassword(formData, 'newPassword')
  if (newPassword !== formPassword(formData, 'newPasswordConfirm')) redirect('/konto?error=mismatch')
  if (validatePassword(newPassword, user.email)) redirect('/konto?error=weak')

  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } })

  const currentToken = (await cookies()).get(SESSION_COOKIE)?.value
  await prisma.session.deleteMany({
    where: { userId: user.id, ...(currentToken ? { tokenHash: { not: hashToken(currentToken) } } : {}) }
  })
  await clearFailures([rule])

  redirect('/konto?passwordChanged=1')
}

/** Legt für ein Konto einen Einladungs-Link an, verschickt ihn (falls SMTP da ist) und zeigt ihn sonst einmalig an. */
async function issueInvite(userId: string, email: string): Promise<'mailed' | 'link'> {
  const token = generateToken()
  await prisma.user.update({
    where: { id: userId },
    data: { resetTokenHash: hashToken(token), resetTokenExpiresAt: new Date(Date.now() + INVITE_VALID_MS) }
  })

  const link = `${baseUrl()}/passwort-zuruecksetzen?token=${token}&invite=1`
  if (await sendInviteEmail(email, link, INVITE_VALID_MS / (24 * 60 * 60 * 1000))) return 'mailed'

  // Ohne Mailversand bekommt NUR das einladende Konto den Link - einmalig, kurzlebig und
  // nur für /nutzer lesbar, nicht als Adress-Parameter (der landet in Verlauf und Logs).
  const cookieStore = await cookies()
  cookieStore.set(INVITE_LINK_COOKIE, link, { ...cookieOptions(120), path: '/nutzer' })
  return 'link'
}

/**
 * Legt ein neues Konto an und lädt die Person ein - der Admin/Creator vergibt nie ein
 * Passwort für andere, sondern die Person legt es selbst über den Einladungs-Link fest.
 * Es gibt keine öffentliche Registrierung. Nur Admins dürfen die Rollen CREATOR/ADMIN
 * vergeben; alle anderen legen ausschließlich MODERATOR-Konten an, damit nicht jeder
 * Creator beliebig neue eigenständige Creator-Konten erzeugen kann.
 */
export async function createUser(formData: FormData) {
  const actor = await requireUser('/nutzer')
  if (actor.role === 'MODERATOR') redirect('/konto')

  const email = normalizeEmail(formString(formData, 'email', 254))
  if (!email) redirect('/nutzer?error=email')

  const requested = formString(formData, 'role', 20) as Role
  const role: Role = actor.role === 'ADMIN' && ROLES.includes(requested) ? requested : 'MODERATOR'

  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    redirect('/nutzer?error=exists')
  }

  const user = await prisma.user.create({
    data: { email, name: formString(formData, 'name', 100) || null, role }
  })
  const result = await issueInvite(user.id, user.email)

  revalidatePath('/nutzer')
  redirect(`/nutzer?created=${result}`)
}

/** Erneuert die Einladung eines Kontos, das noch nie angenommen wurde (Link verloren/abgelaufen). Nur Admins. */
export async function resendInvite(formData: FormData) {
  const actor = await requireUser('/nutzer')
  if (actor.role !== 'ADMIN') return

  const target = await prisma.user.findUnique({
    where: { id: formString(formData, 'userId', 50) },
    include: { _count: { select: { identities: true } } }
  })
  // Nur für offene Einladungen: ein Konto mit Passwort oder Fremdanmeldung hat sie nicht nötig,
  // und "Einladung erneuern" darf kein Weg sein, ein bestehendes Konto zu übernehmen.
  if (!target || target.passwordHash || target._count.identities > 0) return

  const result = await issueInvite(target.id, target.email)
  redirect(`/nutzer?created=${result}`)
}

/**
 * Ändert die Rolle eines Kontos. Nur Admins, und nie für ein Admin-Konto (auch nicht das
 * eigene): So kann niemand versehentlich den letzten Admin-Zugang herabstufen. Admin-
 * Rollen ändern bleibt Server-Zugriff (create-user.js) vorbehalten.
 */
export async function updateUserRole(formData: FormData) {
  const actor = await requireUser('/nutzer')
  if (actor.role !== 'ADMIN') return

  const role = formString(formData, 'role', 20) as Role
  if (!ROLES.includes(role)) return

  const target = await prisma.user.findUnique({ where: { id: formString(formData, 'userId', 50) } })
  if (!target || target.role === 'ADMIN') return

  await prisma.user.update({ where: { id: target.id }, data: { role } })
  revalidatePath('/nutzer')
}

/**
 * Löscht ein Konto samt Sitzungen, Verknüpfungen und Freigaben. Nur Admins, und nie ein
 * Admin-Konto. Abstimmungen, Live-Runden und Fragebögen des Kontos gehen NICHT verloren, sondern an den löschenden
 * Admin über - Stimmen anderer Leute sollen nicht stillschweigend mit einem Konto verschwinden.
 */
export async function deleteUser(formData: FormData) {
  const actor = await requireUser('/nutzer')
  if (actor.role !== 'ADMIN') return

  const target = await prisma.user.findUnique({ where: { id: formString(formData, 'userId', 50) } })
  if (!target || target.role === 'ADMIN') return

  await prisma.$transaction([
    prisma.poll.updateMany({ where: { ownerId: target.id }, data: { ownerId: actor.id } }),
    prisma.liveSession.updateMany({ where: { ownerId: target.id }, data: { ownerId: actor.id } }),
    prisma.survey.updateMany({ where: { ownerId: target.id }, data: { ownerId: actor.id } }),
    prisma.assembly.updateMany({ where: { ownerId: target.id }, data: { ownerId: actor.id } }),
    // Stimmen im Modus ACCOUNT bleiben gezählt (sonst änderten sich Ergebnisse rückwirkend),
    // verlieren aber den Namen - übrig bleibt nur die ID eines Kontos, das es nicht mehr gibt.
    prisma.vote.updateMany({ where: { voterKey: voterKey('ACCOUNT', target.id) }, data: { voterName: null } }),
    prisma.user.delete({ where: { id: target.id } })
  ])

  revalidatePath('/nutzer')
}

/**
 * Erstes Passwort für ein Konto, das sich bisher nur über ein anderes Tool anmeldet - damit es auch hineinkommt, wenn
 * das andere Tool ausfällt. Verlangt Sitzung UND Postfach (Einmal-Link an die Adresse des Kontos): Eine gekaperte
 * Sitzung allein könnte sich sonst einen dauerhaften Zugang schaffen. Deshalb gilt das auch für Admins, die sonst
 * keinen Link per Mail bekommen (requestPasswordReset). Festgelegt wird es in resetPassword.
 */
export async function requestFirstPassword() {
  const user = await requireUser('/konto')
  if (user.hasPassword) redirect('/konto')
  if (!(await reserve([firstPasswordRule(user.id)]))) redirect('/konto?error=linklimit')

  const token = generateToken()
  await prisma.user.update({
    where: { id: user.id },
    data: { resetTokenHash: hashToken(token), resetTokenExpiresAt: new Date(Date.now() + RESET_VALID_MS) }
  })
  if (!(await sendFirstPasswordEmail(user.email, `${baseUrl()}/passwort-zuruecksetzen?token=${token}&invite=1`))) redirect('/konto?error=nomail')
  redirect('/konto?passwordLink=1')
}

/**
 * Entfernt die Verknüpfung mit einem Konto aus einem anderen Tool. Mindestens eine
 * Anmeldemöglichkeit (Passwort oder eine andere Verknüpfung) muss übrig bleiben, sonst
 * sperrt sich die Person selbst aus.
 */
export async function unlinkIdentity(formData: FormData) {
  const user = await requireUser('/konto')

  const identity = await prisma.externalIdentity.findUnique({ where: { id: formString(formData, 'identityId', 50) } })
  if (!identity || identity.userId !== user.id) return

  const others = await prisma.externalIdentity.count({ where: { userId: user.id, id: { not: identity.id } } })
  if (!user.hasPassword && others === 0) redirect('/konto?error=lastlogin')

  await prisma.externalIdentity.delete({ where: { id: identity.id } })
  redirect('/konto?unlinked=1')
}
