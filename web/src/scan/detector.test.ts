import type { BarcodeDetectorOptions, DetectedBarcode } from 'barcode-detector/ponyfill'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const constructed = vi.fn<(options?: BarcodeDetectorOptions) => void>()
const detect = vi.fn<(source: HTMLVideoElement) => Promise<Pick<DetectedBarcode, 'rawValue'>[]>>()
const setZXingModuleOverrides = vi.fn()

vi.mock('barcode-detector/ponyfill', () => ({
  BarcodeDetector: class {
    constructor(options?: BarcodeDetectorOptions) {
      constructed(options)
    }

    detect = detect
  },
  setZXingModuleOverrides,
}))

beforeEach(() => {
  vi.resetModules()
  constructed.mockClear()
  detect.mockReset()
  setZXingModuleOverrides.mockClear()
})

describe('loadDetector', () => {
  it('configures the supported barcode formats including 1D mask codes', async () => {
    const { loadDetector } = await import('./detector')
    await loadDetector()

    expect(constructed).toHaveBeenCalledTimes(1)
    const options = constructed.mock.calls[0][0]
    expect(options?.formats).toEqual([
      'qr_code',
      'data_matrix',
      'code_128',
      'code_39',
      'itf',
      'codabar',
      'ean_13',
      'ean_8',
    ])

    const actual = await vi.importActual<typeof import('barcode-detector/ponyfill')>('barcode-detector/ponyfill')
    const supported = await actual.BarcodeDetector.getSupportedFormats()
    for (const format of options?.formats ?? []) {
      expect(supported).toContain(format)
    }
  })

  it('returns detected raw values and points zxing wasm at the bundled asset', async () => {
    detect.mockResolvedValue([{ rawValue: '523133' }])
    const { loadDetector } = await import('./detector')
    const detector = await loadDetector()

    const source = document.createElement('video')
    await expect(detector.detect(source)).resolves.toEqual(['523133'])
    expect(detect).toHaveBeenCalledWith(source)

    expect(setZXingModuleOverrides).toHaveBeenCalledTimes(1)
    const { locateFile } = setZXingModuleOverrides.mock.calls[0][0] as { locateFile(path: string, prefix: string): string }
    expect(locateFile('zxing_reader.wasm', '/cdn/')).not.toContain('/cdn/')
    expect(locateFile('other.js', '/cdn/')).toBe('/cdn/other.js')
  })
})
