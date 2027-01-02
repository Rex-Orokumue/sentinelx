'use client'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useFormState } from 'react-dom'
import { useState } from 'react'
import { registerForTournament, type RegisterState } from '@/lib/tournaments/actions'
import { joinWaitlist, type JoinWaitlistState } from '@/lib/tournaments/waitlist-actions'
import type { RegView } from '@/lib/tournaments/view'
import { formatNaira } from '@/lib/format'
import { trackEvent } from '@/lib/analytics/track'
import { Field } from '@/components/dashboard/FormField'
import { COINS_HALF_ENTRY, COINS_PER_ENTRY, NAIRA_PER_COIN } from '@/lib/coins/value'
import { RegistrationGate } from './RegistrationGate'
import { SquadEntryFlow } from './SquadEntryFlow'
import { squadInviteShareUrl } from '@/lib/tournaments/squad-share'
import type { RegistrationField } from '@/lib/tournaments/registration-fields'
import { NextMatchInvitationCard } from '@/components/dashboard/NextMatchInvitationCard'

const box = 'rounded-2xl border border-slate-800 bg-slate-900 p-5'

export function RegistrationPanel({
  view,
  tournamentId,
  slug,
  fee,
  entryUnit,
  squadSize,
  mySquad,
  loginHref,
  prefill,
  rules,
  gameName,
  tournamentTitle,
  loggedIn,
  coinBalance,
  acceptsCoins,
  walletBalance,
  invitation,
  hasUsername,
  registrationFields,
}: {
  view: RegView
  tournamentId: string
  slug: string
  fee: number
  entryUnit: 'solo' | 'squad'
  squadSize: number | null
  mySquad: { name: string; inviteCode: string; memberCount: number; teamSize: number } | null
  loginHref: string
  prefill: { username: string; whatsapp: string }
  rules: string[]
  gameName: string
  tournamentTitle: string
  loggedIn: boolean
  coinBalance: number
  acceptsCoins: boolean
  walletBalance: number
  invitation: { id: string; rank: number; deadline: string; tournamentTitle: string; fee: number; status: string; slug: string } | null
  hasUsername: boolean
  registrationFields: RegistrationField[]
}) {
  const bracketHref = `/tournaments/${slug}/bracket`

  if (invitation && (view === 'invitation_only' || view === 'complete_payment')) {
    return <NextMatchInvitationCard invitation={invitation} walletBalance={walletBalance} />
  }

  if (view === 'guest') {
    return (
      <div className={box}>
        <Link
          href={loginHref}
          onClick={() => trackEvent('join_click', { cup_slug: slug })}
          className="block w-full rounded-xl bg-violet-600 px-7 py-3.5 text-center text-sm font-bold text-white transition-colors hover:bg-violet-500"
        >
          {fee === 0 ? 'Register — Free' : `Register — ${formatNaira(fee)}`}
        </Link>
        <p className="mt-2 text-center text-xs text-slate-500">Log in to register and pay.</p>
      </div>
    )
  }

  if (view === 'can_register' || view === 'complete_payment') {
    if (!hasUsername) {
      return (
        <div className={box}>
          <p className="text-sm text-slate-300">Claim your SentinelX username before registering.</p>
          <Link
            href={`/onboarding/username?next=/tournaments/${slug}`}
            className="mt-3 block w-full rounded-xl bg-violet-600 px-7 py-3.5 text-center text-sm font-bold text-white transition-colors hover:bg-violet-500"
          >
            Choose your username
          </Link>
        </div>
      )
    }
    if (entryUnit === 'squad' && view === 'can_register') {
      return (
        <div className={box}>
          <SquadPickerThenRegister
            tournamentId={tournamentId}
            slug={slug}
            fee={fee}
            prefill={prefill}
            rules={rules}
            gameName={gameName}
            tournamentTitle={tournamentTitle}
            coinBalance={coinBalance}
            acceptsCoins={acceptsCoins}
            squadSize={squadSize ?? 0}
            registrationFields={registrationFields}
          />
        </div>
      )
    }
    return (
      <div className={box}>
        <RegisterForm
          tournamentId={tournamentId}
          slug={slug}
          fee={fee}
          prefill={prefill}
          rules={rules}
          gameName={gameName}
          tournamentTitle={tournamentTitle}
          coinBalance={coinBalance}
          acceptsCoins={acceptsCoins}
          isCompletingPayment={view === 'complete_payment'}
          registrationFields={registrationFields}
        />
      </div>
    )
  }

  if (view === 'waitlisted') {
    return (
      <div className={box}>
        <p className="text-center text-sm font-bold text-amber-400">✓ You&apos;re on the waitlist</p>
        <p className="mt-2 text-center text-xs text-slate-500">
          We&apos;ll reach out on WhatsApp if a spot opens up.
        </p>
      </div>
    )
  }

  if (view === 'registered') {
    return (
      <div className={box}>
        <p className="text-center text-sm font-bold text-emerald-400">✓ You&apos;re registered</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Link
            href="/dashboard"
            className="flex-1 rounded-xl border border-slate-700 px-5 py-2.5 text-center text-sm font-bold text-white hover:border-slate-500"
          >
            My Dashboard
          </Link>
          <Link
            href={bracketHref}
            className="flex-1 rounded-xl border border-slate-700 px-5 py-2.5 text-center text-sm font-bold text-white hover:border-slate-500"
          >
            View Bracket
          </Link>
        </div>
        {mySquad && (
          <div className="mt-3 rounded-xl border border-slate-700 bg-slate-950 p-3">
            <p className="text-center text-sm text-slate-300">
              Your squad: <span className="font-bold text-white">{mySquad.name}</span> —{' '}
              {mySquad.memberCount}/{mySquad.teamSize} joined
            </p>
            {mySquad.memberCount < mySquad.teamSize && (
              <>
                <p className="mt-1 text-center text-lg font-bold tracking-widest text-white">{mySquad.inviteCode}</p>
                <a
                  href={squadInviteShareUrl({ tournamentTitle, tournamentSlug: slug, squadName: mySquad.name, inviteCode: mySquad.inviteCode })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block text-center text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                >
                  ↗ Share invite on WhatsApp
                </a>
              </>
            )}
          </div>
        )}
      </div>
    )
  }

  const message =
    view === 'full'
      ? 'This tournament is full.'
      : view === 'ended'
        ? 'This tournament has ended.'
        : view === 'invitation_only'
          ? "This tournament is by invitation only. Check your dashboard if you've been invited."
          : 'Registration is closed.'

  // 'closed' is registration_closed/active. A full free solo cup also takes a
  // waitlist while open, because a freed spot is offered automatically.
  const canOfferWaitlist = view === 'closed' || (view === 'full' && fee === 0 && entryUnit === 'solo')

  return (
    <div className={box}>
      <p className="text-center text-sm font-semibold text-slate-400">{message}</p>
      {view !== 'full' && (
        <Link
          href={bracketHref}
          className="mt-3 block rounded-xl border border-slate-700 px-5 py-2.5 text-center text-sm font-bold text-white hover:border-slate-500"
        >
          View Bracket
        </Link>
      )}
      {canOfferWaitlist &&
        (loggedIn ? (
          <div className="mt-4 border-t border-slate-800 pt-4">
            <p className="mb-3 text-center text-xs text-slate-500">
              {view === 'full'
                ? 'Join the waitlist. If a spot opens, we hold it for you for 12 hours.'
                : 'A registered player drops out sometimes — join the waitlist to be considered as a substitute.'}
            </p>
            {hasUsername ? (
              <WaitlistForm
                tournamentId={tournamentId}
                slug={slug}
                prefill={prefill}
                rules={rules}
                gameName={gameName}
                tournamentTitle={tournamentTitle}
                registrationFields={registrationFields}
              />
            ) : (
              <>
                <p className="mb-3 text-center text-sm text-slate-300">
                  Claim your SentinelX username before joining the waitlist.
                </p>
                <Link
                  href={`/onboarding/username?next=/tournaments/${slug}`}
                  className="block w-full rounded-xl bg-violet-600 px-7 py-3.5 text-center text-sm font-bold text-white transition-colors hover:bg-violet-500"
                >
                  Choose your username
                </Link>
              </>
            )}
          </div>
        ) : (
          <Link
            href={loginHref}
            className="mt-3 block rounded-xl border border-slate-700 px-5 py-2.5 text-center text-sm font-bold text-white hover:border-slate-500"
          >
            Log in to join the waitlist
          </Link>
        ))}
    </div>
  )
}

function WaitlistForm({
  tournamentId,
  slug,
  prefill,
  rules,
  gameName,
  tournamentTitle,
  registrationFields,
}: {
  tournamentId: string
  slug: string
  prefill: { username: string; whatsapp: string }
  rules: string[]
  gameName: string
  tournamentTitle: string
  registrationFields: RegistrationField[]
}) {
  const [state, formAction] = useFormState<JoinWaitlistState, FormData>(joinWaitlist, undefined)

  if (state?.success) {
    return <p className="text-center text-sm font-bold text-amber-400">✓ You&apos;re on the waitlist</p>
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <Field name="displayName" label="Username" defaultValue={prefill.username} readOnly />
      <Field
        name="whatsapp"
        label="WhatsApp number"
        type="tel"
        defaultValue={prefill.whatsapp}
        placeholder="+234…"
      />
      <NumberConsent />
      {registrationFields.map((f) => (
        <Field
          key={f.fieldKey}
          name={f.fieldKey}
          label={f.required ? f.label : `${f.label} (optional)`}
          placeholder={f.placeholder ?? undefined}
          required={f.required}
        />
      ))}
      {state?.error && <p className="text-center text-sm text-red-400">{state.error}</p>}
      {state?.needsUsername && (
        <Link
          href={`/onboarding/username?next=/tournaments/${slug}`}
          className="block text-center text-sm font-bold text-violet-400 hover:text-violet-300"
        >
          Choose your username →
        </Link>
      )}
      <RegistrationGate
        mode="waitlist"
        gameName={gameName}
        tournamentTitle={tournamentTitle}
        rules={rules}
        actionLabel="Join waitlist"
        pendingLabel="Joining…"
      />
    </form>
  )
}

function SquadPickerThenRegister(props: {
  tournamentId: string
  slug: string
  fee: number
  prefill: { username: string; whatsapp: string }
  rules: string[]
  gameName: string
  tournamentTitle: string
  coinBalance: number
  acceptsCoins: boolean
  squadSize: number
  registrationFields: RegistrationField[]
}) {
  const [choice, setChoice] = useState<{ squadId: string; squadName: string } | null>(null)
  const [skipped, setSkipped] = useState(false)

  if (!choice && !skipped) {
    return (
      <SquadEntryFlow
        tournamentId={props.tournamentId}
        tournamentSlug={props.slug}
        tournamentTitle={props.tournamentTitle}
        squadSize={props.squadSize}
        onChosen={setChoice}
        onSkip={() => setSkipped(true)}
      />
    )
  }

  if (skipped) {
    return (
      <>
        <p className="mb-3 text-center text-sm text-slate-300">
          You&apos;ll be grouped into a squad automatically once registration closes.
        </p>
        <RegisterForm {...props} isCompletingPayment={false} />
      </>
    )
  }

  return (
    <>
      <p className="mb-3 text-center text-sm text-slate-300">
        Joining <span className="font-bold text-white">{choice!.squadName}</span>
      </p>
      <RegisterForm {...props} squadId={choice!.squadId} isCompletingPayment={false} />
    </>
  )
}

type CoinTier = '0' | '500' | '1000'

function RegisterForm({
  tournamentId,
  slug,
  fee,
  prefill,
  rules,
  gameName,
  tournamentTitle,
  coinBalance,
  acceptsCoins,
  isCompletingPayment,
  squadId,
  registrationFields,
}: {
  tournamentId: string
  slug: string
  fee: number
  prefill: { username: string; whatsapp: string }
  rules: string[]
  gameName: string
  tournamentTitle: string
  coinBalance: number
  acceptsCoins: boolean
  isCompletingPayment: boolean
  squadId?: string
  registrationFields: RegistrationField[]
}) {
  const [state, formAction] = useFormState<RegisterState, FormData>(registerForTournament, undefined)
  const [tier, setTier] = useState<CoinTier>('0')

  // Spec §4: discount only offered at ₦500+ fee, and only once resuming an
  // already-pending (unpaid) registration doesn't apply — a fresh coin
  // deduction on top of an existing pending Paystack attempt would double-charge coins.
  const discountEligible = acceptsCoins && fee >= 500 && !isCompletingPayment
  const canHalf = discountEligible && coinBalance >= COINS_HALF_ENTRY
  const canFree = discountEligible && coinBalance >= COINS_PER_ENTRY

  const discountNaira = tier === '500' ? Math.round(COINS_HALF_ENTRY * NAIRA_PER_COIN) : tier === '1000' ? Math.round(COINS_PER_ENTRY * NAIRA_PER_COIN) : 0
  const youPay = Math.max(0, fee - discountNaira)
  const label = isCompletingPayment
    ? 'Complete payment →'
    : youPay === 0
      ? 'Pay ₦0 — Confirm Registration'
      : `Register — ${formatNaira(youPay)}`
  const pendingLabel = youPay === 0 ? 'Registering…' : 'Redirecting to payment…'

  return (
    <>
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="tournamentId" value={tournamentId} />
        {squadId && <input type="hidden" name="squadId" value={squadId} />}
        <Field name="displayName" label="Username" defaultValue={prefill.username} readOnly />
        <Field
          name="whatsapp"
          label="WhatsApp number"
          type="tel"
          defaultValue={prefill.whatsapp}
          placeholder="+234…"
        />
        <NumberConsent />
        {registrationFields.map((f) => (
          <Field
            key={f.fieldKey}
            name={f.fieldKey}
            label={f.required ? f.label : `${f.label} (optional)`}
            placeholder={f.placeholder ?? undefined}
            required={f.required}
          />
        ))}
        {(canHalf || canFree) && (
          <div className="rounded-xl border border-slate-700 bg-slate-950 p-3">
            <p className="mb-2 flex items-center justify-between text-xs font-bold text-white">
              <span>🪙 Use SX Coins?</span>
              <span className="font-normal text-slate-500">Your balance: {coinBalance.toLocaleString()} coins</span>
            </p>
            <div className="space-y-1.5 text-sm text-slate-300">
              <label className="flex items-center gap-2">
                <input type="radio" name="coinsUsed" value="0" checked={tier === '0'} onChange={() => setTier('0')} className="accent-violet-600" />
                No discount
              </label>
              {canHalf && (
                <label className="flex items-center gap-2">
                  <input type="radio" name="coinsUsed" value="500" checked={tier === '500'} onChange={() => setTier('500')} className="accent-violet-600" />
                  {COINS_HALF_ENTRY.toLocaleString()} coins — Pay {formatNaira(Math.max(0, fee - Math.round(COINS_HALF_ENTRY * NAIRA_PER_COIN)))} (save {formatNaira(Math.round(COINS_HALF_ENTRY * NAIRA_PER_COIN))})
                </label>
              )}
              {canFree && (
                <label className="flex items-center gap-2">
                  <input type="radio" name="coinsUsed" value="1000" checked={tier === '1000'} onChange={() => setTier('1000')} className="accent-violet-600" />
                  {COINS_PER_ENTRY.toLocaleString()} coins — Free entry (save {formatNaira(Math.round(COINS_PER_ENTRY * NAIRA_PER_COIN))})
                </label>
              )}
            </div>
            <p className="mt-2 text-right text-xs font-bold text-white">You pay: {formatNaira(youPay)}</p>
          </div>
        )}
        {state?.error && <p className="text-center text-sm text-red-400">{state.error}</p>}
        {state?.needsUsername && (
          <Link
            href={`/onboarding/username?next=/tournaments/${slug}`}
            className="block text-center text-sm font-bold text-violet-400 hover:text-violet-300"
          >
            Choose your username →
          </Link>
        )}
        <RegistrationGate
          mode="register"
          onOpen={isCompletingPayment ? undefined : () => trackEvent('join_click', { cup_slug: slug })}
          gameName={gameName}
          tournamentTitle={tournamentTitle}
          rules={rules}
          actionLabel={label}
          pendingLabel={pendingLabel}
        />
      </form>
      <p className="mt-2 text-center text-xs text-slate-500">
        {youPay === 0 && tier !== '0'
          ? 'Free entry — coins cover the full fee.'
          : `Secure payment via Paystack. Entry fee ${formatNaira(youPay)}${tier === '500' ? ' after coin discount' : ''}.`}
      </p>
    </>
  )
}

// Opponents are shown this number so they can arrange the match.
function NumberConsent() {
  const t = useTranslations('matchSafety')
  return <p className="text-[11px] text-slate-500">{t('consent')}</p>
}
