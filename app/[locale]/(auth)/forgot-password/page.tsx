import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/locales'
import { ForgotPasswordForm } from '@/components/auth/ForgotPasswordForm'

export async function generateMetadata(props: { params: Promise<{ locale: Locale }> }) {
  const params = await props.params;
  const t = await getTranslations({ locale: params.locale, namespace: 'auth.meta' })
  return { title: t('forgotPassword'), robots: { index: false, follow: false } }
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations('auth.forgot')
  return (
    <div>
      <h1 className="mb-1 text-xl font-bold">{t('title')}</h1>
      <p className="mb-6 text-sm text-slate-400">{t('subtitle')}</p>
      <ForgotPasswordForm />
    </div>
  )
}
