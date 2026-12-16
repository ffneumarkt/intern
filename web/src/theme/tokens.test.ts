import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const webRoot = resolve(import.meta.dirname, '../..')

function read(relPath: string): string {
  return readFileSync(resolve(webRoot, relPath), 'utf8')
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '')
}

function walkFiles(dir: string, predicate: (name: string) => boolean): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walkFiles(full, predicate))
    else if (predicate(entry)) out.push(full)
  }
  return out
}

describe('theme tokens single source of truth', () => {
  it('keeps index.html theme-color and manifest colors aligned with tokens.css', () => {
    const tokens = stripComments(read('src/theme/tokens.css'))
    const [lightBlock, darkBlock = ''] = tokens.split('@media (prefers-color-scheme: dark)')

    const lightPage = lightBlock.match(/--token-page:\s*(#[0-9a-fA-F]{6})/)?.[1]?.toLowerCase()
    const darkPage = darkBlock.match(/--token-page:\s*(#[0-9a-fA-F]{6})/)?.[1]?.toLowerCase()
    expect(lightPage).toBe('#f2f2f7')
    expect(darkPage).toBe('#080808')

    const html = read('index.html')
    expect(html.toLowerCase()).toContain(`content="${lightPage}" media="(prefers-color-scheme: light)"`)
    expect(html.toLowerCase()).toContain(`content="${darkPage}" media="(prefers-color-scheme: dark)"`)

    const viteConfig = read('vite.config.ts').toLowerCase()
    expect(viteConfig).toContain(`theme_color: '${lightPage}'`)
    expect(viteConfig).toContain(`background_color: '${lightPage}'`)
  })

  it('has no raw hex or rgb/rgba color leaks outside tokens.css', () => {
    const cssFiles = [
      'src/theme/tailwind.css',
      'src/theme/variables.css',
      'src/theme/ui.css',
      'src/transportDocument/transportDocument.css',
    ]
    const rawColor = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/
    for (const rel of cssFiles) {
      const cleaned = stripComments(read(rel))
      expect(cleaned, `raw color found in ${rel}`).not.toMatch(rawColor)
    }

    const tsFiles = [
      ...walkFiles(resolve(webRoot, 'src/components'), (f) => /\.tsx?$/.test(f) && !f.includes('.test.')),
      ...walkFiles(resolve(webRoot, 'src/pages'), (f) => /\.tsx?$/.test(f) && !f.includes('.test.')),
    ]
    for (const file of tsFiles) {
      const cleaned = stripComments(readFileSync(file, 'utf8'))
      expect(cleaned, `raw color found in ${file}`).not.toMatch(rawColor)
      expect(cleaned, `direct --token-* reference in ${file}; use --app-* or Tailwind tokens`).not.toContain('--token-')
    }
  })

  it('keeps --token-* references inside the theme bridge files and keeps variables.css free of component rules', () => {
    for (const rel of ['src/theme/ui.css', 'src/transportDocument/transportDocument.css']) {
      const cleaned = stripComments(read(rel))
      expect(cleaned, `direct --token-* reference in ${rel}; use --app-*`).not.toContain('--token-')
    }
    const vars = stripComments(read('src/theme/variables.css')).trim()
    expect(vars).toMatch(/^:root\s*\{[\s\S]*\}$/)
  })
})
