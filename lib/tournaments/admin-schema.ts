import { z } from 'zod'

const optionalText = (max: number) => z.union([z.literal(''), z.string().trim().max(max)])
const optionalUrl = z.union([z.literal(''), z.string().trim().url('Enter a valid URL')])
// <input type="datetime-local"> yields 'YYYY-MM-DDTHH:mm' (no seconds/offset).
const localDateTime = z.union([
  z.literal(''),
  z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Enter a valid date and time'),
])
const money = (max: number) =>
  z.coerce.number().int('Whole naira only').min(0, 'Cannot be negative').max(max, 'Amount is too large')

export const tournamentSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(120, 'Title is too long'),
    gameId: z.string().uuid('Choose a game'),
    slug: z.union([z.literal(''), z.string().trim().max(120)]),
    description: optionalText(2000),
    bannerUrl: optionalUrl,
    cardImageUrl: optionalUrl,
    registrationFee: money(1_000_000),
    prizePool: money(1_000_000_000),
    // Upper bound is the points-race one. The 64 cap is a HEAD-TO-HEAD limit —
    // a knockout bracket is power-of-two bounded — and it is applied by the
    // refinement below rather than here, because a BR field of 96 across four
    // lobbies is completely normal.
    maxPlayers: z.union([
      z.literal(''),
      z.coerce.number().int().min(2, 'At least 2 players').max(200, 'At most 200 players'),
    ]),
    registrationStart: localDateTime,
    registrationEnd: localDateTime,
    tournamentStart: localDateTime,
    tournamentEnd: localDateTime,
    rules: optionalText(5000),
    dataSupportText: optionalText(500),
    dataSupportWhatsapp: optionalText(20),
    tournamentType: z.enum(['open', 'community_club', 'masters', 'champions_cup']),
    seasonId: z.union([z.literal(''), z.string().uuid()]),
    format: z.enum(['group_knockout', 'round_robin', 'intergroup']).default('group_knockout'),
    // Intergroup cups only; blank shows "Group A" / "Group B".
    sideAName: z.string().trim().max(40, 'Side names are at most 40 characters').default(''),
    sideBName: z.string().trim().max(40, 'Side names are at most 40 characters').default(''),
    // Distinct from `format` above, which is the head-to-head SHAPE
    // (group_knockout / round_robin / intergroup). This is which engine runs at all.
    competitionFormat: z.enum(['head_to_head', 'points_race']).default('head_to_head'),
    entryUnit: z.enum(['solo', 'squad']).default('solo'),
    squadSize: z.union([z.literal(''), z.coerce.number().int().min(2).max(6)]).default(''),
    // Mode/Format/Map are FKs into the catalogue tables; '' means "not a
    // mode-based game" and maps to NULL.
    modeId: z.union([z.literal(''), z.string().uuid()]).default(''),
    formatId: z.union([z.literal(''), z.string().uuid()]).default(''),
    defaultMapId: z.union([z.literal(''), z.string().uuid()]).default(''),
    // An FK into game_mode_match_rules, same trust model as modeId/formatId/
    // defaultMapId: the schema checks shape only, and which rules are valid
    // for the chosen mode is the catalogue's job, not an enum here — a fixed
    // enum is exactly what would make PUBG's TPP/FPP a code change.
    matchRuleId: z.union([z.literal(''), z.string().uuid()]).default(''),
    // An FK into match_types, same trust model as modeId/formatId/
    // defaultMapId/matchRuleId: the schema checks shape only, and which
    // match types are valid (and which are merely "coming soon") is the
    // catalogue's job — match_types.available gates selectability, not this
    // schema, so enabling Bo3 or adding a new option is a data change, not a
    // code change.
    matchTypeId: z.union([z.literal(''), z.string().uuid()]).default(''),
    manualKnockoutPairing: z
      .union([z.literal('true'), z.literal('false'), z.literal(''), z.boolean()])
      .transform((v) => v === true || v === 'true')
      .default(false),
    // A test cup is hidden from the public. Only admins can set it.
    isTest: z
      .union([z.literal('true'), z.literal('false'), z.literal(''), z.boolean()])
      .transform((v) => v === true || v === 'true')
      .default(false),
    // Admin only (a release refunds money): ask entrants to confirm before the draw.
    requiresConfirmation: z
      .union([z.literal('true'), z.literal('false'), z.literal(''), z.boolean()])
      .transform((v) => v === true || v === 'true')
      .default(false),
    // Admin only: open match check-in around the time the two players agreed.
    useAgreedTime: z
      .union([z.literal('true'), z.literal('false'), z.literal(''), z.boolean()])
      .transform((v) => v === true || v === 'true')
      .default(false),
    acceptsCoins: z
      .union([z.literal('true'), z.literal('false'), z.boolean()])
      .transform((v) => v === true || v === 'true')
      .default(true),
    prizeSecond: z.union([z.literal(''), money(1_000_000_000)]).default(''),
    prizeThird: z.union([z.literal(''), money(1_000_000_000)]).default(''),
    // For the prize rule only; Spec 4 replaces these with a sponsors relation.
    sponsorName: optionalText(120).default(''),
    sponsorAmount: z.union([z.literal(''), money(1_000_000_000)]).default(''),
  })
  .refine((d) => !d.sponsorAmount || d.sponsorName !== '', {
    message: 'Name the sponsor.',
    path: ['sponsorName'],
  })
  .refine((d) => d.tournamentType === 'open' || d.seasonId !== '', {
    message: 'Choose a season for this tournament type.',
    path: ['seasonId'],
  })
  .refine((d) => d.entryUnit === 'solo' || d.squadSize !== '', {
    message: 'Enter how many players are in a squad.',
    path: ['squadSize'],
  })
  // (No "squads are points-race only" rule: the DB constraint behind it was
  // dropped in 20260913154729 for team-vs-team, and a head-to-head squad
  // tournament is now a supported shape.)
  // A knockout bracket is power-of-two bounded, so head-to-head stops at 64.
  // Enforced here rather than in the field so a points race is not limited by
  // a constraint that belongs to the other engine — closeRegistration applies
  // the same split.
  .refine(
    (d) => d.competitionFormat === 'points_race' || d.maxPlayers === '' || d.maxPlayers <= 64,
    { message: 'Head-to-head tournaments support at most 64 players.', path: ['maxPlayers'] },
  )
  // Invitation cups cannot ask for confirmation: a release cannot undo an invitation payment.
  .transform((d) => ({
    ...d,
    requiresConfirmation: d.requiresConfirmation && d.tournamentType !== 'masters' && d.tournamentType !== 'champions_cup',
  }))

export type TournamentInput = z.infer<typeof tournamentSchema>
