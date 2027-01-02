import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PLATFORM_TIMEZONE } from './zone'

const root = fileURLToPath(new URL('../..', import.meta.url))

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) return sourceFiles(path)
    const isSource = /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
    return isSource && entry.name !== 'types.ts' ? [path] : []
  })
}

// Good enough for this guard: drops block comments and whole-line or trailing
// line comments, while leaving `https://` inside strings alone.
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
}

describe('PLATFORM_TIMEZONE', () => {
  it('is Lagos', () => {
    expect(PLATFORM_TIMEZONE).toBe('Africa/Lagos')
  })

  it('is the only place the zone name is written', () => {
    const offenders = ['lib', 'app', 'components']
      .flatMap(sourceFiles)
      .filter((path) => path !== 'lib/time/zone.ts')
      .filter((path) => /['"`]Africa\/Lagos['"`]/.test(withoutComments(readFileSync(join(root, path), 'utf8'))))

    expect(offenders.sort()).toEqual([])
  }, 60_000) // reads every source file, slow on a cold disk
})
