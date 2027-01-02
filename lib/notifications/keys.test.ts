import { describe, it, expect } from 'vitest'
import { regKey, reminderKey, reminder60Key, reminder15Key, proposalKey, agreedKey, proposalNudgeKey, resultKey, prizeKey, disqualifyKey, noshowKey } from './keys'

describe('dedupe keys', () => {
  it('formats each key type', () => {
    expect(regKey('r1')).toBe('reg:r1')
    expect(reminderKey('m1', 'p1')).toBe('reminder:m1:p1')
    expect(resultKey('m1', 'p1')).toBe('result:m1:p1')
    expect(prizeKey('w1')).toBe('prize:w1')
    expect(disqualifyKey('reg1')).toBe('disqualify:reg1')
    expect(noshowKey('m1', 'staff1')).toBe('noshow:m1:staff1')
    expect(reminder60Key('m1', 'p1', 'T')).toBe('reminder60:m1:p1:T')
    expect(reminder15Key('m1', 'p1', 'T')).toBe('reminder15:m1:p1:T')
    expect(proposalKey('s1', 'p1')).toBe('match_proposal:s1:p1')
    expect(agreedKey('pr1', 'p1')).toBe('match_agreed:pr1:p1')
    expect(proposalNudgeKey('s1', 'p1')).toBe('match_proposal_nudge:s1:p1')
  })
})
