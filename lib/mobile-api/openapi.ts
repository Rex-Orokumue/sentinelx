import { z } from 'zod'
import type { Endpoint } from './define-endpoint'

// zod 4.6 changed how it writes two things. The Flutter app generates code from this contract,
// so they are still written as before: nullable as `anyOf`, and the same email pattern.
const EMAIL_PATTERN = "^(?!\\.)(?!.*\\.\\.)([A-Za-z0-9_'+\\-\\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$"

function asBefore(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(asBefore)
  if (!node || typeof node !== 'object') return node
  const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, asBefore(v)]))
  if (out.format === 'email' && typeof out.pattern === 'string') out.pattern = EMAIL_PATTERN
  if (Array.isArray(out.type) && out.type.length === 2 && out.type.includes('null')) {
    const { type, ...rest } = out
    return { anyOf: [{ type: (type as string[]).find((t) => t !== 'null'), ...rest }, { type: 'null' }] }
  }
  return out
}

function schemaOf(s: z.ZodTypeAny): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(s) as Record<string, unknown>
  return asBefore(rest) as Record<string, unknown>
}

const ERROR_RESPONSES = {
  '400': { $ref: '#/components/responses/ValidationFailed' },
  '401': { $ref: '#/components/responses/Unauthorized' },
  '403': { $ref: '#/components/responses/Forbidden' },
  '426': { $ref: '#/components/responses/UpgradeRequired' },
  '500': { $ref: '#/components/responses/Internal' },
}

// Statuses a streaming endpoint can answer with BEFORE the first byte (after it, failures are terminal events).
const STREAM_ERROR_RESPONSES = {
  '429': { $ref: '#/components/responses/RateLimited' },
  '503': { $ref: '#/components/responses/Unavailable' },
}

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
})

const STREAM_COMPONENT_RESPONSES = {
  RateLimited: {
    ...errorResponse('Too many requests (code `chat_rate_limited`; `fields.retryAfterSeconds` and the Retry-After header say when to retry).'),
    headers: { 'Retry-After': { description: 'Seconds until the caller may retry.', schema: { type: 'integer' } } },
  },
  Unavailable: errorResponse('The service is temporarily unavailable (code `chat_unavailable`).'),
}

export function buildOpenApi(endpoints: Endpoint[]): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {}
  const hasStream = endpoints.some((e) => e.meta.stream)
  for (const { meta } of [...endpoints].sort((a, b) => a.meta.path.localeCompare(b.meta.path) || a.meta.method.localeCompare(b.meta.method))) {
    const full = `/api/mobile/v1${meta.path}`
    paths[full] ??= {}
    paths[full][meta.method.toLowerCase()] = {
      operationId: meta.operationId,
      summary: meta.summary,
      security: meta.auth === 'public' ? [] : [{ bearerAuth: [] }],
      ...(meta.parameters ? { parameters: meta.parameters } : {}),
      ...(meta.body
        ? { requestBody: { required: true, content: { 'application/json': { schema: schemaOf(meta.body) } } } }
        : {}),
      responses: {
        '200': meta.stream
          ? {
              description: meta.stream.description,
              content: {
                'application/x-ndjson': {
                  schema: { type: 'string', description: 'One JSON object per line.' },
                  'x-event-schema': schemaOf(meta.stream.events),
                },
              },
            }
          : {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { type: 'object', required: ['data'], properties: { data: schemaOf(meta.response) } },
                },
              },
            },
        ...ERROR_RESPONSES,
        ...(meta.stream ? STREAM_ERROR_RESPONSES : {}),
      },
    }
  }

  return {
    openapi: '3.1.0',
    info: { title: 'Sentinel X Mobile API', version: '1' },
    servers: [{ url: 'https://sentinelxesports.com.ng' }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        ApiError: {
          type: 'object',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                fields: { type: 'object', additionalProperties: { type: 'string' } },
                details: {
                  type: 'object',
                  additionalProperties: true,
                  description: 'Structured, code-specific data (for example deletion blockers).',
                },
              },
            },
          },
        },
      },
      responses: {
        ValidationFailed: errorResponse('Request body failed validation (code `validation_failed`).'),
        Unauthorized: errorResponse('Missing or invalid bearer token (code `unauthorized`).'),
        Forbidden: errorResponse('Authenticated but not allowed (code `forbidden`).'),
        UpgradeRequired: errorResponse('X-App-Version is below the supported minimum (code `app_update_required`).'),
        Internal: errorResponse('Unexpected server error (code `internal`).'),
        ...(hasStream ? STREAM_COMPONENT_RESPONSES : {}),
      },
    },
  }
}
