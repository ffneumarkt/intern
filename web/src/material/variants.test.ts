import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { content } from '../content'
import { MASK_VARIANTS, variantLabel } from './variants'

const repoRoot = resolve(import.meta.dirname, '../../..')

describe('mask variant schema alignment', () => {
  it('matches backend defaults.json and internal/material/variants.go', () => {
    const defaults = JSON.parse(readFileSync(resolve(repoRoot, 'backend/internal/defaults/defaults.json'), 'utf8')) as {
      categories: { name: string; variants?: string[] }[]
    }
    const masks = defaults.categories.find((c) => c.name === 'Atemschutzmasken')
    expect(masks?.variants).toEqual([...MASK_VARIANTS])

    const goSource = readFileSync(resolve(repoRoot, 'backend/internal/material/variants.go'), 'utf8')
    for (const v of MASK_VARIANTS) {
      expect(goSource).toContain(`"${v}"`)
    }
  })

  it('provides a CMS display label for every schema variant', () => {
    for (const v of MASK_VARIANTS) {
      expect(content.material.variantLabels[v]).toBeTruthy()
      expect(variantLabel(v)).toBe(content.material.variantLabels[v])
    }
    expect(variantLabel('Unbekannt')).toBe('Unbekannt')
  })
})
