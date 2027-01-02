// Termii and Meta are not configured in production, so no page may promise a
// WhatsApp message. Restore the wording listed in docs/ops/production-handoff.md
// (and change this test) when either is switched on.
import { describe, expect, it } from 'vitest'
import en from '@/messages/en.json'
import fr from '@/messages/fr.json'
import pcm from '@/messages/pcm.json'

describe.each([['en', en], ['fr', fr], ['pcm', pcm]] as const)('WhatsApp promises (%s)', (_locale, m) => {
  it('promises no confirmation, reminder or code', () => {
    const text = [
      m.auth.phoneStep.subtitle,
      m.tournamentGuide.registeringList,
      m.tournamentGuide.afterRegP2,
      m.howItWorks.step3Body,
    ]
    for (const line of text) {
      // The one allowed mention says that the feature is off.
      if (line !== m.auth.phoneStep.subtitle) expect(line).not.toContain('WhatsApp')
    }
    expect(m.auth.phoneStep.subtitle).toMatch(/not switched on|pas encore activée|never dey switched on/)
  })
})
