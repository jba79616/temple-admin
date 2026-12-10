// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { click, mount, type Mounted } from '../testing/dom'
import { isPhoneOrTablet, pdfUrl, usePdfDownload } from './pdf'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('isPhoneOrTablet', () => {
  it.each([
    [IPHONE, 5, true], [ANDROID, 5, true], [MAC, 5, true], // iPadOS 送 Mac 的 UA，但有觸控
    [MAC, 0, false], [WINDOWS, 0, false], [WINDOWS, 10, false],
  ])('%s with %i touch points → %s', (userAgent, maxTouchPoints, expected) => {
    expect(isPhoneOrTablet({ userAgent, maxTouchPoints })).toBe(expected)
  })
})

describe('pdfUrl', () => {
  it('encodes the print page and asks for inline only when told to', () => {
    expect(pdfUrl('/print/cards?year=2026&lightTypeId=1')).toBe('/api/print/pdf?path=%2Fprint%2Fcards%3Fyear%3D2026%26lightTypeId%3D1')
    expect(pdfUrl('/print/labels', true)).toBe('/api/print/pdf?path=%2Fprint%2Flabels&inline=true')
  })
})

function Button({ onError }: { onError: (m: string) => void }) {
  const pdf = usePdfDownload(onError)
  return <button type="button" onClick={() => pdf.download('/print/labels')}>下載 PDF</button>
}

describe('usePdfDownload', () => {
  let m: Mounted
  beforeEach(() => { m = mount() })
  afterEach(() => { m.unmount(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('on a phone opens the inline PDF in a new tab right in the tap, without fetching first', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: IPHONE, maxTouchPoints: 5 })
    const open = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    await m.render(<Button onError={vi.fn()} />)
    await click(m.container.querySelector('button')!)
    expect(open).toHaveBeenCalledExactlyOnceWith('/api/print/pdf?path=%2Fprint%2Flabels&inline=true', '_blank')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('on a computer still downloads the attachment through fetch, with the server file name', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: WINDOWS, maxTouchPoints: 0 })
    const open = vi.spyOn(window, 'open')
    const fetchSpy = vi.fn(async () => new Response(new Blob(['%PDF']), {
      headers: { 'Content-Disposition': "attachment; filename*=UTF-8''%E5%B8%96%E5%AD%90%E6%A8%99%E7%B1%A4.pdf" },
    }))
    vi.stubGlobal('fetch', fetchSpy)
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const clicked: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.download) })
    await m.render(<Button onError={vi.fn()} />)
    await click(m.container.querySelector('button')!)
    await vi.waitFor(() => expect(clicked).toEqual(['帖子標籤.pdf']))
    expect(fetchSpy).toHaveBeenCalledWith('/api/print/pdf?path=%2Fprint%2Flabels', { credentials: 'same-origin' })
    expect(open).not.toHaveBeenCalled()
  })
})
