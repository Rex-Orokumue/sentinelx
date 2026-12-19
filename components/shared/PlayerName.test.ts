import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlayerName } from './PlayerName'

const render = (props: { name: string; username?: string | null }) => renderToStaticMarkup(createElement(PlayerName, props))

describe('PlayerName', () => {
  it('shows the name with the @username under it', () => {
    expect(render({ name: 'HOOLIGANS', username: 'Yvonne' })).toMatch(/HOOLIGANS<\/span><span[^>]*>@Yvonne<\/span>/)
  })

  it('shows only the name when there is no username (squads, TBD, deleted players)', () => {
    expect(render({ name: 'TBD', username: null })).not.toContain('@')
  })
})
