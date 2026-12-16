import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { content, format, RichText } from './index'

function walkStrings(node: unknown, path: string, visit: (path: string, value: string) => void) {
  if (typeof node === 'string') {
    visit(path, node)
  } else if (Array.isArray(node)) {
    node.forEach((item, i) => walkStrings(item, `${path}[${i}]`, visit))
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      walkStrings(value, path ? `${path}.${key}` : key, visit)
    }
  }
}

describe('content catalog', () => {
  it('loads all CMS domain catalogs with non-empty strings', () => {
    const seen: string[] = []
    walkStrings(content, '', (path, value) => {
      expect(value.trim().length, `empty string at ${path}`).toBeGreaterThan(0)
      seen.push(path)
    })
    expect(seen.length).toBeGreaterThan(150)
  })

  it('interpolates {placeholders} and preserves unknown keys', () => {
    expect(format('Hallo {name}, {count} Geräte', { name: 'Max', count: 3 })).toBe('Hallo Max, 3 Geräte')
    expect(format('Unbekannt: {missing}', {})).toBe('Unbekannt: {missing}')
  })

  it('renders bold text, external links, and internal route links safely', () => {
    render(
      <MemoryRouter>
        <p>
          <RichText
            text="Hallo **{name}**, siehe [Impressum](route:imprint), [Mail](mailto:{email}), [Tel]({phoneHref}) und [Web](https://example.org)."
            values={{ name: 'Anna', email: 'test@example.com', phoneHref: 'tel:+4312345' }}
          />
        </p>
      </MemoryRouter>,
    )

    expect(screen.getByText('Anna').tagName).toBe('STRONG')
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/info/impressum')
    expect(screen.getByRole('link', { name: 'Mail' })).toHaveAttribute('href', 'mailto:test@example.com')
    expect(screen.getByRole('link', { name: 'Tel' })).toHaveAttribute('href', 'tel:+4312345')
    expect(screen.getByRole('link', { name: 'Web' })).toHaveAttribute('href', 'https://example.org')
  })

  it('never parses markup injected through interpolated values and blocks disallowed href schemes', () => {
    const evilName = '[Passwort erneuern](https://evil.example/login) **fett**'
    render(
      <MemoryRouter>
        <p data-testid="rich">
          <RichText
            text="Hallo {name} (**{name}**): [http](http://evil.example), [js](javascript:void), [data](data:text/html,x), [unknown](route:nope)."
            values={{ name: evilName }}
          />
        </p>
      </MemoryRouter>,
    )

    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(evilName, { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByTestId('rich')).toHaveTextContent(
      `Hallo ${evilName} (${evilName}): http, js, data, unknown.`,
    )
  })

  it('does not resolve prototype keys in format()', () => {
    expect(format('Key: {toString} {constructor}', { name: 'Max' })).toBe('Key: {toString} {constructor}')
  })
})
