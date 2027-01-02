// The cup form's string values, and how a stored cup fills them.
import type { Database } from '@/lib/supabase/types'
import { toDateTimeLocal } from '@/lib/format'

export type TournamentRow = Database['public']['Tables']['tournaments']['Row']

export interface TournamentFormValues {
  id?: string
  title: string
  slug: string
  gameId: string
  description: string
  bannerUrl: string
  cardImageUrl: string
  registrationFee: string
  acceptsCoins: boolean
  prizePool: string
  maxPlayers: string
  registrationStart: string
  registrationEnd: string
  tournamentStart: string
  tournamentEnd: string
  rules: string
  dataSupportText: string
  dataSupportWhatsapp: string
  tournamentType: string
  seasonId: string
  format: string
  sideAName: string
  sideBName: string
  manualKnockoutPairing: boolean
  prizeSecond: string
  prizeThird: string
  competitionFormat: string
  entryUnit: string
  squadSize: string
  modeId: string
  formatId: string
  defaultMapId: string
  matchRuleId: string
  matchTypeId: string
  sponsorName: string
  sponsorAmount: string
  isTest?: boolean
  useAgreedTime?: boolean
  requiresConfirmation?: boolean
}

export const EMPTY_TOURNAMENT_VALUES: TournamentFormValues = {
  title: '',
  slug: '',
  gameId: '',
  description: '',
  bannerUrl: '',
  cardImageUrl: '',
  registrationFee: '500',
  acceptsCoins: true,
  prizePool: '0',
  maxPlayers: '',
  registrationStart: '',
  registrationEnd: '',
  tournamentStart: '',
  tournamentEnd: '',
  rules: '',
  dataSupportText: '',
  dataSupportWhatsapp: '',
  tournamentType: 'open',
  seasonId: '',
  format: 'group_knockout',
  sideAName: '',
  sideBName: '',
  manualKnockoutPairing: false,
  prizeSecond: '',
  prizeThird: '',
  competitionFormat: 'head_to_head',
  entryUnit: 'solo',
  squadSize: '',
  modeId: '',
  formatId: '',
  defaultMapId: '',
  matchRuleId: '',
  matchTypeId: '',
  sponsorName: '',
  sponsorAmount: '',
}

const num = (n: number | null | undefined) => (n == null ? '' : String(n))

export function valuesFromRow(t: TournamentRow): TournamentFormValues {
  return {
    id: t.id,
    title: t.title,
    slug: t.slug,
    gameId: t.game_id,
    description: t.description ?? '',
    bannerUrl: t.banner_url ?? '',
    cardImageUrl: t.card_image_url ?? '',
    registrationFee: num(t.registration_fee),
    acceptsCoins: t.accepts_coins,
    prizePool: num(t.prize_pool),
    maxPlayers: num(t.max_players),
    registrationStart: toDateTimeLocal(t.registration_start),
    registrationEnd: toDateTimeLocal(t.registration_end),
    tournamentStart: toDateTimeLocal(t.tournament_start),
    tournamentEnd: toDateTimeLocal(t.tournament_end),
    rules: t.rules ?? '',
    dataSupportText: t.data_support_text ?? '',
    dataSupportWhatsapp: t.data_support_whatsapp ?? '',
    tournamentType: t.tournament_type,
    seasonId: t.season_id ?? '',
    format: t.format,
    sideAName: t.side_a_name ?? '',
    sideBName: t.side_b_name ?? '',
    manualKnockoutPairing: t.manual_knockout_pairing,
    prizeSecond: num(t.prize_second),
    prizeThird: num(t.prize_third),
    competitionFormat: t.competition_format ?? 'head_to_head',
    entryUnit: t.entry_unit ?? 'solo',
    squadSize: num(t.squad_size),
    modeId: t.mode_id ?? '',
    formatId: t.format_id ?? '',
    defaultMapId: t.default_map_id ?? '',
    matchRuleId: t.match_rule_id ?? '',
    matchTypeId: t.match_type_id ?? '',
    sponsorName: t.sponsor_name ?? '',
    sponsorAmount: t.sponsor_amount ? String(t.sponsor_amount) : '',
    isTest: t.is_test,
    useAgreedTime: t.use_agreed_time ?? false,
    requiresConfirmation: t.requires_confirmation ?? false,
  }
}
