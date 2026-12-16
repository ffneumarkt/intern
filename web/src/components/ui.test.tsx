import { fireEvent, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ActionBar, BlockButton, Card, ErrorText, Hint } from './ui'

describe('ErrorText', () => {
  it('shows the message as danger text', () => {
    const { container } = render(<ErrorText>Speichern fehlgeschlagen.</ErrorText>)
    const text = container.querySelector('p')!
    expect(text).toHaveTextContent('Speichern fehlgeschlagen.')
    expect(text).toHaveClass('text-destructive')
  })

  it.each([undefined, null, '', false])('shows nothing for %j', (message) => {
    const { container } = render(<ErrorText>{message}</ErrorText>)
    expect(container.firstChild).toBeNull()
  })

  it('passes a role on, for messages that should be announced', () => {
    const { container } = render(<ErrorText role="status">Kamerazugriff verweigert</ErrorText>)
    expect(container.querySelector('p')).toHaveAttribute('role', 'status')
  })
})

describe('ActionBar', () => {
  it('is the sticky bar at the bottom of a page, around its buttons', () => {
    const { container } = render(
      <ActionBar>
        <button>Speichern</button>
      </ActionBar>,
    )
    const bar = container.firstElementChild!
    expect(bar).toHaveClass('ui-actions')
    expect(bar).toContainElement(container.querySelector('button'))
  })
})

describe('Hint', () => {
  it('is a muted paragraph', () => {
    const { container } = render(<Hint>Weiteres Gerät scannen?</Hint>)
    expect(container.querySelector('p')).toHaveClass('ui-hint')
  })

  it('can be centred and takes extra spacing', () => {
    const { container } = render(
      <Hint center style={{ margin: '6px 0 14px' }}>
        oder
      </Hint>,
    )
    const p = container.querySelector('p')!
    expect(p).toHaveClass('ui-hint', 'ui-hint--center')
    expect(p.style.margin).toBe('6px 0px 14px')
  })
})

describe('Card', () => {
  it('is a white card around its content', () => {
    const { container } = render(<Card>Inhalt</Card>)
    expect(container.firstElementChild).toHaveTextContent('Inhalt')
    expect(container.firstElementChild).toHaveClass('bg-background')
  })

  it('can be a warning card', () => {
    const { container } = render(<Card tone="warning">Nicht gefunden</Card>)
    expect(container.firstElementChild).toHaveClass('bg-warn-surface')
  })
})

describe('BlockButton', () => {
  it('is a full-width button that passes its props on', () => {
    const { getByRole } = render(
      <BlockButton fill="outline" disabled>
        Fertig
      </BlockButton>,
    )
    const button = getByRole('button', { name: 'Fertig' })
    expect(button).toHaveClass('w-full')
    expect(button).toHaveAttribute('data-block', 'true')
    expect(button).toHaveAttribute('data-variant', 'outline')
    expect(button).toBeDisabled()
  })

  it('reacts to a click and is not a submit button unless asked to be', () => {
    const onClick = vi.fn()
    const { getByRole } = render(<BlockButton onClick={onClick}>Speichern</BlockButton>)
    const button = getByRole('button', { name: 'Speichern' })
    expect(button).toHaveAttribute('type', 'button')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  // Tinted (outline) buttons stay borderless in iOS style, using their own tint instead of the red default.
  it.each([
    ['danger' as const, 'bg-destructive/12', 'dark:bg-destructive/22', 'text-destructive'],
    ['medium' as const, 'bg-fill', 'dark:bg-fill-strong', 'text-foreground'],
  ])('tints a %s outline button cleanly without a border', (color, background, darkBackground, text) => {
    const { getByRole } = render(
      <BlockButton fill="outline" color={color}>
        Los
      </BlockButton>,
    )
    const button = getByRole('button', { name: 'Los' })
    expect(button).toHaveClass(background, darkBackground, text, 'border-transparent')
    expect(button.className).not.toContain('outline-fill')
    expect(button.className).not.toContain('outline-line')
  })

  it('tints a quiet check button green, not in the red of the app', () => {
    const { getByRole } = render(
      <BlockButton fill="outline" color="check">
        Prüfen
      </BlockButton>,
    )
    const button = getByRole('button', { name: 'Prüfen' })
    expect(button).toHaveClass('bg-check-text/12', 'dark:bg-check-text/22', 'text-check-text', 'border-transparent')
    expect(button.className).not.toContain('outline-fill')
    expect(button.className).not.toContain('text-primary')
  })

  it.each([
    [{ color: 'check' as const }, 'check'],
    [{ color: 'danger' as const }, 'destructive'],
    [{ fill: 'clear' as const }, 'ghost'],
    [{}, 'default'],
  ])('maps %j to the %s variant', (props, variant) => {
    const { getByRole } = render(<BlockButton {...props}>Los</BlockButton>)
    expect(getByRole('button', { name: 'Los' })).toHaveAttribute('data-variant', variant)
  })

  it('becomes a link with a routerLink', () => {
    const { getByRole } = render(
      <MemoryRouter>
        <BlockButton routerLink="/material">Zur Liste</BlockButton>
      </MemoryRouter>,
    )
    expect(getByRole('link', { name: 'Zur Liste' })).toHaveAttribute('href', '/material')
  })
})
