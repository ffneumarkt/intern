import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { resetAdmin } from './fakeAdmin'
import { resetContact } from './fakeContact'
import { resetMaterial } from './fakeMaterial'
import { resetNotifications } from './fakeNotifications'
import { resetPasskeys } from './fakePasskeys'
import { resetPush } from './fakePush'
import { resetScanner } from './fakeScanner'
import { resetSetup } from './fakeSetup'
import { resetTransport } from './fakeTransport'

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

beforeEach(() => {
  resetMaterial()
  resetPasskeys()
  resetNotifications()
  resetPush()
  resetTransport()
  resetScanner()
  resetSetup()
  resetAdmin()
  resetContact()
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

// jsdom lacks hit testing, which ion-segment uses for its indicator.
document.elementFromPoint = () => null
