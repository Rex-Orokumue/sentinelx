'use client'
import Link from 'next/link'
import { useFormState, useFormStatus } from 'react-dom'
import {
  openRegistration,
  type PublishState,
} from '@/lib/tournaments/admin-actions'
import { CancelTournamentButton } from './CancelTournamentButton'
import { CloseWithoutWinnerButton } from './CloseWithoutWinnerButton'
import { GameBadge } from '@/components/game/GameBadge'
import { HideTournamentButton } from './HideTournamentButton'
import { DeleteTournamentButton } from './DeleteTournamentButton'

function OpenRegistrationButton({ canPublish }: { canPublish: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={!canPublish || pending}
      className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-40"
    >
      {pending ? 'Opening…' : 'Open registration'}
    </button>
  )
}

export interface AdminTournamentRow {
  id: string
  title: string
  slug: string
  status: string
  gameName: string | null
  gameIconUrl: string | null
  gameCategory: string | null
  publishBlockers: string[] // from missingForPublish; only meaningful when status === 'draft'
  isHidden: boolean // deactivated: left out of public lists and totals (tournaments.is_test)
  hasEntries: boolean // any registration at all; a cup with none can be deleted
  paidRegistrations: number
  acceptsInvitations: boolean // Masters / Champions Cup: shows the Invitations shortcut
  hasDisputedFinal: boolean // true when this tournament's final match is status 'disputed'
}

const STATUS: Record<string, string> = {
  draft: 'text-slate-400',
  registration_open: 'text-emerald-400',
  registration_closed: 'text-amber-400',
  active: 'text-violet-400',
  completed: 'text-blue-400',
}

export function TournamentListRow({ t, isAdmin }: { t: AdminTournamentRow; isAdmin: boolean }) {
  const [openState, openAction] = useFormState<PublishState, FormData>(openRegistration, undefined)
  const isDraft = t.status === 'draft'
  const canPublish = isDraft && t.publishBlockers.length === 0
  const canCancel = isAdmin && ['registration_open', 'registration_closed', 'active'].includes(t.status)
  const canCloseWithoutWinner = isAdmin && t.status === 'active' && t.hasDisputedFinal

  return (
    <div className={`rounded-2xl border border-slate-800 bg-slate-900 p-4 ${t.isHidden ? 'opacity-70' : ''}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <GameBadge
            name={t.gameName ?? 'No game'}
            iconUrl={t.gameIconUrl}
            category={t.gameCategory}
            size="md"
            className="shrink-0"
          />
          <div className="min-w-0">
            <p className="truncate font-bold text-white">{t.title}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {t.gameName ?? 'No game'} ·{' '}
              <span className={STATUS[t.status] ?? 'text-slate-400'}>
                {t.status.replace(/_/g, ' ')}
              </span>
              {t.isHidden && (
                <span className="ml-2 rounded-full border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-400">
                  Deactivated
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/tournaments/${t.id}/edit`}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
          >
            Edit
          </Link>
          <Link
            href={`/admin/tournaments/${t.id}/registrations`}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
          >
            Registrations
          </Link>
          <Link
            href={`/admin/tournaments/${t.id}/bracket`}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
          >
            Bracket
          </Link>
          <Link
            href={`/admin/tournaments/${t.id}/matches`}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
          >
            Matches
          </Link>
          <Link
            href={`/admin/tournaments/${t.id}/results`}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
          >
            Results
          </Link>
          {t.acceptsInvitations && (
            <Link
              href={`/admin/tournaments/${t.id}/invitations`}
              className="rounded-lg border border-violet-500/40 px-3 py-1.5 text-xs font-bold text-violet-300 hover:bg-violet-500/10"
            >
              Invitations
            </Link>
          )}
          {isDraft && (
            <form action={openAction}>
              <input type="hidden" name="id" value={t.id} />
              <OpenRegistrationButton canPublish={canPublish} />
            </form>
          )}
          {isAdmin && (
            <HideTournamentButton
              id={t.id}
              title={t.title}
              isHidden={t.isHidden}
              status={t.status}
              paidRegistrations={t.paidRegistrations}
            />
          )}
          {isAdmin && !t.hasEntries && <DeleteTournamentButton id={t.id} title={t.title} />}
          {canCloseWithoutWinner && <CloseWithoutWinnerButton id={t.id} title={t.title} />}
          {canCancel && (
            <CancelTournamentButton id={t.id} title={t.title} paidRegistrations={t.paidRegistrations} />
          )}
        </div>
      </div>

      {isDraft && t.publishBlockers.length > 0 && (
        <p className="mt-2 text-xs text-amber-400/80">
          To open registration, add: {t.publishBlockers.join(', ')}.
        </p>
      )}
      {openState?.fieldErrors && (
        <p className="mt-2 text-xs text-amber-400/80">
          Missing: {openState.fieldErrors.join(', ')}.
        </p>
      )}
      {openState?.error && <p className="mt-2 text-xs text-red-400">{openState.error}</p>}
    </div>
  )
}
