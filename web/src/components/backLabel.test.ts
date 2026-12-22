import { describe, expect, it } from 'vitest'
import { paths } from '../routes'
import { backLabel } from './backLabel'

describe('backLabel', () => {
  it('names the page the back button leads to', () => {
    expect(backLabel(paths.dueList)).toBe('Material')
    expect(backLabel(paths.materialDue)).toBe('Fällig')
    expect(backLabel(paths.materialStock)).toBe('Bestand')
    expect(backLabel(paths.adminItems('c1'))).toBe('Geräte')
    expect(backLabel(paths.adminCheckTypes('c1'))).toBe('Prüfarten')
    expect(backLabel(paths.item('m01'))).toBe('Gerät')
    expect(backLabel(paths.admin)).toBe('Verwaltung')
  })
  it('says Zurück for a page it does not know', () => {
    expect(backLabel('/irgendwo')).toBe('Zurück')
  })
})
