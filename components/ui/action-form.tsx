'use client'

import { startTransition, type ComponentProps } from 'react'

type Props = Omit<ComponentProps<'form'>, 'action'> & {
  // The dispatcher returned by useFormState.
  action: (formData: FormData) => void
}

// Use this instead of <form action={dispatch}> for every useFormState form.
//
// React 19 resets a form's fields after its `action` runs, even when the action
// returned an error, so a bad phone number or a server error wiped everything the
// player had typed. Dispatching from onSubmit instead keeps the values.
// useFormStatus still reports pending, and `action` stays on the element so a
// submit made before hydration still works.
export function ActionForm({ action, onSubmit, children, ...props }: Props) {
  function submit(event: Parameters<NonNullable<Props['onSubmit']>>[0]) {
    // The caller goes first: a confirm() that is declined cancels the submit.
    onSubmit?.(event)
    if (event.defaultPrevented) return
    event.preventDefault()

    const data = new FormData(event.currentTarget)
    // Add the clicked button's name and value ourselves: older phone browsers
    // don't support `new FormData(form, submitter)`.
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    if (submitter?.name) data.append(submitter.name, submitter.value)

    startTransition(() => action(data))
  }

  return (
    <form {...props} action={action} onSubmit={submit}>
      {children}
    </form>
  )
}
