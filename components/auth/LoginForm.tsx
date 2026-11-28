'use client'
import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Eye, EyeOff } from 'lucide-react'
import { login, resendConfirmation, type ActionState } from '@/lib/auth/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { GoogleSignInButton } from './GoogleSignInButton'
import { ActionForm } from '@/components/ui/action-form'

function SubmitButton() {
  const t = useTranslations('auth.login')
  const { pending } = useFormStatus()
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? t('submitting') : t('submit')}
    </Button>
  )
}

function ResendButton() {
  const t = useTranslations('auth.login')
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="font-semibold text-violet-400 hover:text-violet-300 disabled:opacity-60"
    >
      {pending ? t('resending') : t('resend')}
    </button>
  )
}

export function LoginForm() {
  const t = useTranslations('auth')
  const [state, formAction] = useFormState<ActionState, FormData>(login, undefined)
  const [resendState, resendAction] = useFormState<ActionState, FormData>(resendConfirmation, undefined)
  const [email, setEmail] = useState('')
  const [showPw, setShowPw] = useState(false)
  const next = useSearchParams().get('next') ?? '/dashboard'

  return (
    <div className="space-y-4">
      <ActionForm action={formAction} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('common.email')}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">{t('common.password')}</Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              required
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPw((s) => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
              aria-label={showPw ? t('common.hidePassword') : t('common.showPassword')}
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {state?.errorCode && <p className="text-sm text-red-400">{t(`errors.${state.errorCode}`)}</p>}
        <SubmitButton />
      </ActionForm>

      {state?.needsConfirmation && !resendState?.noticeCode && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-sm text-slate-300">
          <ActionForm action={resendAction}>
            <input type="hidden" name="email" value={email} />
            <ResendButton />
          </ActionForm>
          <p className="mt-1 text-xs text-slate-500">{t('login.resendHint')}</p>
        </div>
      )}
      {resendState?.noticeCode && (
        <p className="text-sm text-emerald-400">{t(`notices.${resendState.noticeCode}`)}</p>
      )}
      {resendState?.errorCode && (
        <p className="text-sm text-red-400">{t(`errors.${resendState.errorCode}`)}</p>
      )}

      <div className="flex justify-between text-sm text-slate-400">
        <Link href="/forgot-password" className="hover:text-white">{t('login.forgot')}</Link>
        <Link href="/signup" className="hover:text-white">{t('login.createAccount')}</Link>
      </div>
      <div className="flex items-center gap-3 py-2">
        <div className="h-px flex-1 bg-slate-800" />
        <span className="text-xs text-slate-500">{t('common.or')}</span>
        <div className="h-px flex-1 bg-slate-800" />
      </div>
      <GoogleSignInButton next={next} />
    </div>
  )
}
