'use client'
import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { Check, X, Loader2, AlertTriangle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { claimUsername, type ClaimUsernameState } from '@/lib/onboarding/actions'
import { useUsernameAvailability } from '@/hooks/useUsernameAvailability'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ActionForm } from '@/components/ui/action-form'

function SubmitButton({ disabled }: { disabled: boolean }) {
  const t = useTranslations('auth.usernameStep')
  const { pending } = useFormStatus()
  return (
    <Button type="submit" className="w-full" disabled={disabled || pending}>
      {pending ? t('submitting') : t('submit')}
    </Button>
  )
}

export function ClaimUsernameForm({
  defaultUsername = '',
  next,
}: {
  defaultUsername?: string
  next?: string
}) {
  const t = useTranslations('auth')
  const [username, setUsername] = useState(defaultUsername)
  const [state, formAction] = useFormState<ClaimUsernameState, FormData>(claimUsername, undefined)
  const availability = useUsernameAvailability(username)

  return (
    <ActionForm action={formAction} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="space-y-1.5">
        <Label htmlFor="username-input">{t('common.username')}</Label>
        <div className="relative">
          <Input
            id="username-input"
            name="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2">
            {availability === 'checking' && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
            {availability === 'available' && <Check className="h-4 w-4 text-green-500" />}
            {(availability === 'taken' || availability === 'invalid') && <X className="h-4 w-4 text-red-500" />}
            {availability === 'unknown' && <AlertTriangle className="h-4 w-4 text-amber-500" />}
          </span>
        </div>
        {availability === 'taken' && <p className="text-sm text-red-400">{t('availability.taken')}</p>}
        {availability === 'invalid' && (
          <p className="text-sm text-red-400">{t('availability.invalid')}</p>
        )}
        {availability === 'unknown' && (
          <p className="text-sm text-amber-400">{t('availability.unknown')}</p>
        )}
      </div>
      {state?.errorCode && <p className="text-sm text-red-400">{t(`errors.${state.errorCode}`)}</p>}
      <SubmitButton disabled={availability !== 'available' && availability !== 'unknown'} />
    </ActionForm>
  )
}
