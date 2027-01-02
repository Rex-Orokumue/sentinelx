import { recordHeartbeat } from './heartbeat'

/**
 * Records how a cron route's run ended, without changing what it returns. The
 * write is not awaited, so a slow database cannot slow the job (production is a
 * long-running Node process, so it still completes).
 */
export function withHeartbeat(job: string, handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      const response = await handler(req)
      // 401 is a stranger knocking, not a run of the job.
      if (response.status !== 401) {
        void recordHeartbeat(job, response.ok ? { ok: true } : { ok: false, error: `HTTP ${response.status}` })
      }
      return response
    } catch (error) {
      void recordHeartbeat(job, { ok: false, error: error instanceof Error ? error.message : String(error) })
      throw error
    }
  }
}
