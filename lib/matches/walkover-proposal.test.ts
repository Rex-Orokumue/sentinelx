import { describe, it, expect } from 'vitest'
import { deriveWalkoverProposal, describeProposal } from './walkover-proposal'

const base = { status: 'scheduled', hasSubmission: false, checkedInA: false, checkedInB: false, reports: [] }

describe('deriveWalkoverProposal', () => {
  it('gives the walkover to the only side that checked in', () => {
    expect(deriveWalkoverProposal({ ...base, checkedInA: true })).toEqual({ side: 'a', reason: 'sole_check_in' })
    expect(deriveWalkoverProposal({ ...base, checkedInB: true, status: 'live' })).toEqual({ side: 'b', reason: 'sole_check_in' })
  })
  it('backs an unanswered report when nobody checked in', () => {
    expect(deriveWalkoverProposal({ ...base, reports: [{ reportedSide: 'b', respondedAt: null }] })).toEqual({ side: 'a', reason: 'report_unanswered' })
    expect(deriveWalkoverProposal({ ...base, reports: [{ reportedSide: 'b', respondedAt: 'x' }] })).toEqual({ side: 'none', reason: 'no_check_ins' })
    expect(deriveWalkoverProposal({ ...base, reports: [{ reportedSide: 'b', respondedAt: null }, { reportedSide: 'a', respondedAt: null }] })).toEqual({ side: 'none', reason: 'no_check_ins' })
  })
  it('proposes a mutual no-show when neither turned up', () => {
    expect(deriveWalkoverProposal(base)).toEqual({ side: 'none', reason: 'no_check_ins' })
  })
  it('asks an admin to investigate when both were there', () => {
    expect(deriveWalkoverProposal({ ...base, checkedInA: true, checkedInB: true })).toEqual({ side: 'none', reason: 'both_present_no_result' })
  })
  it('proposes nothing once a result was submitted or the match is closed', () => {
    expect(deriveWalkoverProposal({ ...base, hasSubmission: true, checkedInA: true })).toBeNull()
    for (const status of ['completed', 'disputed', 'cancelled', 'forfeited', 'bye']) {
      expect(deriveWalkoverProposal({ ...base, status })).toBeNull()
    }
  })
})

describe('describeProposal', () => {
  it('says what time the two sides had agreed', () => {
    expect(describeProposal({ side: 'none', reason: 'no_check_ins', nameA: 'Dayo', nameB: 'Ife', agreedAt: '2027-03-05T19:00:00.000Z' })).toBe(
      'Neither Dayo nor Ife checked in. Agreed time: Fri 20:00 WAT.',
    )
  })

  it('says what the evidence is', () => {
    expect(describeProposal({ side: 'a', reason: 'sole_check_in', nameA: 'Dayo', nameB: 'Ife' })).toBe('Dayo checked in; Ife did not.')
    expect(describeProposal({ side: 'none', reason: 'no_check_ins', nameA: 'Dayo', nameB: 'Ife' })).toBe('Neither Dayo nor Ife checked in.')
  })
})
