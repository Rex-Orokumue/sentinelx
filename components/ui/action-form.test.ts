// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement as h, useActionState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useFormStatus } from 'react-dom'
import { ActionForm } from './action-form'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let container: HTMLDivElement
beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

type Result = { error?: string } | undefined
let received: FormData[] = []
let release: (r: Result) => void = () => {}

function Pending() {
  return h('output', null, useFormStatus().pending ? 'pending' : 'idle')
}

const fields = (): ReactNode[] => [
  h('input', { key: 't', name: 'phone', defaultValue: '' }),
  h('textarea', { key: 'a', name: 'note', defaultValue: '' }),
  h('select', { key: 's', name: 'country', defaultValue: '' }, h('option', { value: '' }, '-'), h('option', { value: 'NG' }, 'Nigeria')),
  h('input', { key: 'c', name: 'agree', type: 'checkbox' }),
  h('input', { key: 'h', name: 'id', type: 'hidden', value: 'row-1', readOnly: true }),
  h('button', { key: 'b', type: 'submit', name: 'decision', value: 'approve' }, 'Go'),
  h(Pending, { key: 'p' }),
]

function Harness({ plain, onSubmit }: { plain?: boolean; onSubmit?: (e: { preventDefault(): void }) => void }) {
  const [state, dispatch] = useActionState<Result, FormData>((_previous, data) => {
    received.push(data)
    return new Promise<Result>((resolve) => (release = resolve))
  }, undefined)
  const form = plain
    ? h('form', { action: dispatch }, ...fields())
    : h(ActionForm, { action: dispatch, onSubmit }, ...fields())
  return h('div', null, form, h('p', null, state?.error ?? ''))
}

const $ = <T extends Element>(selector: string) => container.querySelector(selector) as T
const values = () => ({
  phone: $<HTMLInputElement>('[name=phone]').value,
  note: $<HTMLTextAreaElement>('[name=note]').value,
  country: $<HTMLSelectElement>('[name=country]').value,
  agree: $<HTMLInputElement>('[name=agree]').checked,
})
const typed = { phone: '123', note: 'keep me', country: 'NG', agree: true }

async function fillAndSubmit(props: Parameters<typeof Harness>[0] = {}) {
  received = []
  await act(async () => root.render(h(Harness, props)))
  $<HTMLInputElement>('[name=phone]').value = typed.phone
  $<HTMLTextAreaElement>('[name=note]').value = typed.note
  $<HTMLSelectElement>('[name=country]').value = typed.country
  $<HTMLInputElement>('[name=agree]').checked = true
  await act(async () => $<HTMLButtonElement>('button').click())
}
const finish = (result: Result) => act(async () => release(result))

describe('ActionForm', () => {
  it('control: a plain React 19 form wipes what was typed when the action returns an error', async () => {
    await fillAndSubmit({ plain: true })
    await finish({ error: 'Enter a valid number' })
    expect(values()).not.toEqual(typed)
  })

  it('keeps every field after a validation or server error', async () => {
    await fillAndSubmit()
    await finish({ error: 'Enter a valid number' })
    expect(container.querySelector('p')!.textContent).toBe('Enter a valid number')
    expect(values()).toEqual(typed)
  })

  it('keeps the fields after success too, as it did on React 18', async () => {
    await fillAndSubmit()
    await finish(undefined)
    expect(values()).toEqual(typed)
  })

  it('sends the typed fields and the clicked button', async () => {
    await fillAndSubmit()
    expect(received).toHaveLength(1)
    expect(received[0].get('phone')).toBe('123')
    expect(received[0].get('id')).toBe('row-1')
    expect(received[0].getAll('decision')).toEqual(['approve'])
    await finish(undefined)
  })

  it('still reports pending to useFormStatus', async () => {
    await fillAndSubmit()
    expect(container.querySelector('output')!.textContent).toBe('pending')
    await finish(undefined)
    expect(container.querySelector('output')!.textContent).toBe('idle')
  })

  it('does not run the action when the caller cancels the submit', async () => {
    await fillAndSubmit({ onSubmit: (e) => e.preventDefault() })
    expect(received).toHaveLength(0)
    expect(values()).toEqual(typed)
  })
})
