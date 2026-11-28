import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/locales'
import { SignupWizard } from '@/components/auth/SignupWizard'

export async function generateMetadata(props: { params: Promise<{ locale: Locale }> }) {
  const params = await props.params;
  const t = await getTranslations({ locale: params.locale, namespace: 'auth.meta' })
  return { title: t('signup'), robots: { index: false, follow: false } }
}

export default async function SignupPage(props: { searchParams: Promise<{ ref?: string }> }) {
  const searchParams = await props.searchParams;
  return <SignupWizard refCode={searchParams.ref ?? null} />
}
