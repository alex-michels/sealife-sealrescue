import { globSync, readFileSync } from 'node:fs'
import postcss from 'postcss'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const frontend = 'src/app/(frontend)/'
const globals = frontend + 'globals.css'
const palettePage = frontend + '[site]/[locale]/styleguide/page.tsx'
const read = (file: string) => readFileSync(file, 'utf8')
const theme = postcss.parse(read(globals))
const colors = new Map<string, string>()
theme.walkAtRules('theme', (rule) => {
  rule.walkDecls(/^--color-/, (decl) => {
    colors.set(decl.prop.slice('--color-'.length), decl.value.toLowerCase())
  })
})

// DESIGN_BRIEF §2a. Catch raw CSS variables, Tailwind utilities (including
// variants and opacity modifiers) and literal copies of the brand colours.
const primitives = [
  'fog',
  'fog-blue',
  'ink',
  'baltic',
  'azure',
  'azure-bright',
  'azure-soft',
  'pebble',
  'sandbank',
  'buoy',
  'buoy-dark',
]
const utility =
  'bg|text|border(?:-[trblxyse])?|divide|ring(?:-offset)?|outline|decoration|fill|stroke|caret|accent|from|via|to|shadow|placeholder'
const primitive = new RegExp(
  String.raw`(?:--(?:color-)?|\b(?:${utility})-)(?:${primitives.join('|')})(?![\w-])` +
    String.raw`|\b(?:${utility})-(?:[a-z]+-\d{2,3}\b|\[#[a-f\d]{3,8}\])` +
    String.raw`|(?:color|background|fill|stroke)\s*[:=]\s*['"]?#[a-f\d]{3,8}\b` +
    String.raw`|(?:${primitives.map((key) => colors.get(key)).join('|')})(?![\da-f])`,
  'i',
)
const accentBackground =
  /\bbg-accent(?![\w-])|(?:\bbackground(?:-?color)?['"]?\s*:\s*['"]?var\(\s*|\bbg-(?:\[var\(|\())--color-accent(?![\w-])/i
const whiteText =
  /\btext-white\b|\b(?:color['"]?\s*:\s*['"]?|text-\[)(?:white\b|#fff(?:fff)?\b|var\(--color-white\))/i
const bannedFont = /\bbaloo(?:[\s_+-]|%20)*2\b/i

function violation(value: string) {
  const raw = value.match(primitive)
  if (raw) return `primitive ${raw[0]}`
  if (accentBackground.test(value) && whiteText.test(value)) return 'white on accent'
}

function inspect(file: string, source: string) {
  const issues = new Set<string>()
  function check(value: string, line: number) {
    const reason = violation(value)
    if (reason) issues.add(`${file}:${line} — ${reason}`)
  }
  if (file.endsWith('.css')) {
    const css = postcss.parse(source)
    css.walkComments((comment) => {
      comment.remove()
    })
    css.walkRules((rule) => {
      // The global base gradient and @theme define the palette. Component
      // classes in the same file must follow the same rules as CSS modules.
      if (file === globals && rule.parent?.type === 'atrule' && rule.parent.params === 'base')
        return
      check(rule.toString(), rule.source?.start?.line ?? 1)
    })
  } else {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
    function visit(node: ts.Node) {
      // Only the swatch table presents primitives as data, never the rest of the page.
      if (
        file === palettePage &&
        ts.isVariableDeclaration(node) &&
        node.name.getText(tree) === 'palette'
      )
        return
      if (
        ts.isStringLiteralLike(node) ||
        ts.isTemplateExpression(node) ||
        ts.isJsxAttributes(node) ||
        (ts.isObjectLiteralExpression(node) &&
          node.properties.some((p) => p.name?.getText(tree).startsWith('background')))
      ) {
        check(node.getText(tree), tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1)
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  return [...issues]
}

describe('QA-28 · public design tokens', () => {
  const files = globSync([
    'src/**/*.{ts,tsx,css,scss,js,jsx}',
    'public/**/*.{html,css,js,mjs,svg,woff,woff2,ttf,otf}',
    'package.json',
  ])
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !file.includes('/vendor/'))

  it('reserves the light coral for decoration and the dark coral for critical actions', () => {
    for (const name of primitives) expect(colors.get(name), name).toMatch(/^#[a-f0-9]{6}$/)
    expect(colors.get('accent')).toBe(colors.get('buoy'))
    expect(colors.get('critical')).toBe(colors.get('buoy-dark'))
    expect(colors.get('critical')).not.toBe(colors.get('accent'))
  })

  it('keeps pages, components and CSS rules on semantic colours', () => {
    const ui = files.filter((file) => file.startsWith(frontend))
    expect(ui).toContain(palettePage)
    expect(ui).toContain(globals)
    expect(ui.flatMap((file) => inspect(file, read(file)))).toEqual([])
  })

  it('does not import, declare or bundle the excluded font', () => {
    const forbidden = files.filter((file) => {
      if (bannedFont.test(file)) return true
      if (/\.(woff2?|otf|ttf)$/.test(file)) return false
      return bannedFont.test(
        read(file)
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^\s*\/\/.*$/gm, ''),
      )
    })
    expect(forbidden).toEqual([])
  })

  it('recognises common bypasses without rejecting semantic names or comments', () => {
    for (const value of [
      'hover:bg-baltic/50',
      'var(--ink)',
      'stroke-azure-bright',
      'bg-[#EE5A36]',
      'text-red-600',
      'fill="#99ffee"',
      'text-white hover:bg-accent',
      'bg-[var(--color-accent)] text-white',
      'text-white bg-(--color-accent)',
    ]) {
      expect(violation(value), value).toBeTruthy()
    }
    expect(
      inspect(
        'file.tsx',
        '<div className="text-white" style={{ backgroundColor: "var(--color-accent)" }} />',
      ),
    ).not.toEqual([])
    expect(
      inspect('file.css', '.cta { color: white; background: var(--color-accent); }'),
    ).not.toEqual([])
    expect(inspect('file.tsx', '/* bg-ink */ const button = "bg-critical text-white"')).toEqual([])
    expect(violation('border-accent bg-accent-cool')).toBeUndefined()
    expect(bannedFont.test('Baloo_2')).toBe(true)
    expect(bannedFont.test('Baloo+2')).toBe(true)
  })
})
