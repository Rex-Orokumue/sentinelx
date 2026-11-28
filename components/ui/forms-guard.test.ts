// Source-level guards for two React 19 form traps that types and builds don't catch.
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..')

function tsxFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return tsxFiles(path)
    return entry.name.endsWith('.tsx') ? [path] : []
  })
}

const sources = [...tsxFiles('app'), ...tsxFiles('components')].map((path) => {
  const file = relative(ROOT, join(ROOT, path)).replace(/\\/g, '/')
  return { file, source: ts.createSourceFile(file, readFileSync(join(ROOT, path), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) }
})

function visit(node: ts.Node, fn: (n: ts.Node) => void) {
  fn(node)
  ts.forEachChild(node, (child) => visit(child, fn))
}

type Element = ts.JsxOpeningElement | ts.JsxSelfClosingElement
const isElement = (n: ts.Node): n is Element => ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)
const attribute = (element: Element, source: ts.SourceFile, name: string) =>
  element.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(source) === name)

describe('form guards', () => {
  it('every useFormState form uses ActionForm, so typed values survive a failed submit', () => {
    const offenders: string[] = []
    let checked = 0
    for (const { file, source } of sources) {
      const dispatchers = new Set<string>()
      visit(source, (n) => {
        if (!ts.isVariableDeclaration(n) || !ts.isArrayBindingPattern(n.name) || !n.initializer) return
        const second = n.name.elements[1]
        if (/^use(FormState|ActionState)\b/.test(n.initializer.getText(source)) && second && ts.isBindingElement(second)) {
          dispatchers.add(second.name.getText(source))
        }
      })
      visit(source, (n) => {
        if (!isElement(n)) return
        const action = attribute(n, source, 'action')?.initializer
        if (!action || !ts.isJsxExpression(action) || !dispatchers.has(action.expression?.getText(source) ?? '')) return
        checked++
        if (n.tagName.getText(source) !== 'ActionForm') offenders.push(`${file}: <${n.tagName.getText(source)}>`)
      })
    }
    expect(checked).toBeGreaterThan(100)
    expect(offenders).toEqual([])
  })

  // A field called "id" replaces form.id in the browser. React 19 reads form.id when it
  // adds the clicked button's value, and silently loses that value. Other names here
  // shadow form properties the same way.
  it('a form with a named submit button has no field that shadows a form property', () => {
    const shadowing = new Set(['id', 'name', 'action', 'method', 'elements', 'submit', 'reset'])
    const offenders: string[] = []
    let formsWithNamedButtons = 0
    for (const { file, source } of sources) {
      const named: Element[] = []
      const fieldNames: string[] = []
      visit(source, (n) => {
        if (!isElement(n)) return
        const tag = n.tagName.getText(source)
        const name = attribute(n, source, 'name')?.initializer
        if (!name) return
        if (/button/i.test(tag)) named.push(n)
        else if (/^(input|select|textarea|Input|Textarea)$/.test(tag) && ts.isStringLiteral(name)) fieldNames.push(name.text)
      })
      if (!named.length) continue
      formsWithNamedButtons++
      // Per file rather than per <form>: the button is often its own component.
      for (const field of fieldNames) if (shadowing.has(field)) offenders.push(`${file}: field "${field}"`)
    }
    expect(formsWithNamedButtons).toBeGreaterThan(0)
    expect(offenders).toEqual([])
  })
})
