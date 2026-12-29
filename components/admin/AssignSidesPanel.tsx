'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { assignSides, setEntrantSide, type AssignSidesState } from '@/lib/tournaments/sides-admin-actions'
import { sideDisplayName, sidesReadiness, type SideNames } from '@/lib/tournaments/sides'

export interface SidePanelEntrant {
  registrationId: string
  username: string
  side: string | null
}

const field =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none'

function SaveButton() {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-violet-600 px-4 py-2 text-sm font-bold text-white hover:bg-violet-500 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
    >
      {pending ? 'Saving…' : 'Assign sides'}
    </button>
  )
}

function EntrantRow({
  tournamentId,
  entrant,
  names,
  editable,
}: {
  tournamentId: string
  entrant: SidePanelEntrant
  names: SideNames
  editable: boolean
}) {
  const [state, action] = useFormState<AssignSidesState, FormData>(setEntrantSide, undefined)
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0 truncate text-sm text-slate-200">{entrant.username}</span>
      <form action={action}>
        <input type="hidden" name="tournamentId" value={tournamentId} />
        <input type="hidden" name="registrationId" value={entrant.registrationId} />
        <select
          // Remount when the saved side changes, so a pasted-list assignment shows.
          key={entrant.side ?? ''}
          name="side"
          aria-label={`Side for ${entrant.username}`}
          defaultValue={entrant.side ?? ''}
          disabled={!editable}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-white disabled:opacity-60"
        >
          <option value="">No side</option>
          <option value="a">A · {sideDisplayName('a', names)}</option>
          <option value="b">B · {sideDisplayName('b', names)}</option>
        </select>
      </form>
      {state?.error && <p className="w-full text-xs text-red-400">{state.error}</p>}
    </li>
  )
}

export function AssignSidesPanel({
  tournamentId,
  entrants,
  names,
  editable,
}: {
  tournamentId: string
  entrants: SidePanelEntrant[]
  names: SideNames
  editable: boolean
}) {
  const [state, action] = useFormState<AssignSidesState, FormData>(assignSides, undefined)
  const { a, b, unassigned, problem } = sidesReadiness(entrants)

  return (
    <div className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <h3 className="text-sm font-bold text-white">Sides</h3>
      <p className="mt-1 text-sm text-slate-400">
        {sideDisplayName('a', names)}: {a} · {sideDisplayName('b', names)}: {b} · No side: {unassigned.length}
      </p>
      {problem && <p className="mt-1 text-sm text-amber-400">{problem}</p>}
      {!problem && a !== b && (
        <p className="mt-1 text-sm text-amber-400">The sides are uneven, so some players will rest on some matchdays.</p>
      )}

      {editable ? (
        <form action={action} className="mt-3 space-y-3">
          <input type="hidden" name="tournamentId" value={tournamentId} />
          <div className="grid gap-3 sm:grid-cols-2">
            {(['A', 'B'] as const).map((letter) => (
              <label key={letter} className="space-y-1.5 text-sm font-medium text-slate-300">
                <span className="block">
                  {sideDisplayName(letter === 'A' ? 'a' : 'b', names)} usernames, one per line
                </span>
                <textarea name={`side${letter}`} rows={6} autoCapitalize="none" spellCheck={false} className={field} />
              </label>
            ))}
          </div>
          <SaveButton />
          {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
          {state?.success && (
            <p className="text-sm text-emerald-400">
              Assigned {state.assigned} player{state.assigned === 1 ? '' : 's'}.
            </p>
          )}
          {state?.unmatched && state.unmatched.length > 0 && (
            <p className="text-sm text-amber-400">Not registered here: {state.unmatched.join(', ')}</p>
          )}
        </form>
      ) : (
        <p className="mt-2 text-xs text-slate-500">The bracket is published, so sides are locked.</p>
      )}

      <ul className="mt-3 divide-y divide-slate-800">
        {entrants.map((entrant) => (
          <EntrantRow
            key={entrant.registrationId}
            tournamentId={tournamentId}
            entrant={entrant}
            names={names}
            editable={editable}
          />
        ))}
      </ul>
    </div>
  )
}
