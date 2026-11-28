// @vitest-environment jsdom
// Pay and Reject share one form; the server only knows which was clicked from the
// button's name/value. If that stops arriving, no withdrawal can be resolved.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'

const resolveWalletWithdrawal = vi.hoisted(() => vi.fn(async (_previous: unknown, _data: FormData) => undefined))
vi.mock('@/lib/wallet/admin-actions', () => ({ resolveWalletWithdrawal }))

import { WalletWithdrawalQueueRow } from './WalletWithdrawalQueueRow'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const req = { id: 'wd-1', playerName: 'Ada', amount: 500, bankName: 'Test Bank', accountNumber: '0000000000', accountName: 'ADA' }

describe('WalletWithdrawalQueueRow', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    resolveWalletWithdrawal.mockClear()
  })

  it.each([
    ['Pay', 'paid'],
    ['Reject', 'rejected'],
  ])('%s sends action=%s with the request id and note', async (label, action) => {
    const container = document.body.appendChild(document.createElement('div'))
    const root = createRoot(container)
    await act(async () => root.render(h(WalletWithdrawalQueueRow, { req })))
    container.querySelector('textarea')!.value = 'because'

    const button = [...container.querySelectorAll('button')].find((b) => b.textContent === label)!
    await act(async () => button.click())

    expect(resolveWalletWithdrawal).toHaveBeenCalledTimes(1)
    const data = resolveWalletWithdrawal.mock.calls[0][1]
    expect(data.getAll('action')).toEqual([action])
    expect(data.get('requestId')).toBe('wd-1')
    expect(data.get('note')).toBe('because')
    await act(async () => root.unmount())
  })
})
