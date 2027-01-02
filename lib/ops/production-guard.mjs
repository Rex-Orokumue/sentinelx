// Stops local builds and test runs from touching the production database.
// Plain .mjs because next.config.mjs imports it before anything is compiled.

// The project ref is public (it ships in the browser bundle); no key lives here.
const PRODUCTION_PROJECT_REF = 'itxubrkbropttfdackmi'

/**
 * @param {'build' | 'tests'} task
 * @param {Record<string, string | undefined>} env
 */
export function assertNotProduction(task, env = process.env) {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL ?? '').toLowerCase()
  if (!url.includes(PRODUCTION_PROJECT_REF)) return
  // The deploy workflow has to build against production; nothing else should.
  if (task === 'build' && env.ALLOW_PRODUCTION_BUILD === '1') return

  throw new Error(
    `Refusing to run ${task}: NEXT_PUBLIC_SUPABASE_URL points at the production Supabase project. ` +
      'Override the Supabase variables with the staging ones from .env.development.local.',
  )
}
