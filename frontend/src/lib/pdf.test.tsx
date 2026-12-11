// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { click, mount, type Mounted } from '../testing/dom'
import { ANDROID_DONE, ANDROID_KEEP, ANDROID_WAIT, browser, IOS_DONE, IOS_HINT, IOS_WAIT, isPhoneOrTablet, PDF_FAILED, pdfCookieState, pdfDevice, pdfUrl, usePdfDownload, warnsOnDownload } from './pdf'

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

describe('pdfDevice', () => {
  it('tells iPhone, iPad, Android and computers apart', () => {
    expect(pdfDevice({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe('ios')
    expect(pdfDevice({ userAgent: MAC, maxTouchPoints: 5 })).toBe('ios')
    expect(pdfDevice({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe('android')
    expect(pdfDevice({ userAgent: WINDOWS, maxTouchPoints: 10 })).toBe('desktop')
    expect(pdfDevice({ userAgent: MAC, maxTouchPoints: 0 })).toBe('desktop')
  })
})

describe('warnsOnDownload', () => {
  it.each([
    ['http:', '100.106.146.124', true], ['http:', '192.168.1.20', true], ['http:', 'temple.local', true],
    ['http:', 'localhost', false], ['http:', '127.0.0.1', false], ['https:', '100.106.146.124', false],
  ])('%s//%s → %s', (protocol, hostname, expected) => {
    expect(warnsOnDownload({ protocol, hostname })).toBe(expected)
  })
})

describe('pdfUrl', () => {
  it('encodes the print page and asks for inline only when told to', () => {
    expect(pdfUrl('/print/cards?year=2026&lightTypeId=1')).toBe('/api/print/pdf?path=%2Fprint%2Fcards%3Fyear%3D2026%26lightTypeId%3D1')
    expect(pdfUrl('/print/labels', { inline: true })).toBe('/api/print/pdf?path=%2Fprint%2Flabels&inline=true')
    expect(pdfUrl('/print/labels', { token: 'abc123XYZ789' })).toBe('/api/print/pdf?path=%2Fprint%2Flabels&token=abc123XYZ789')
  })
})

function Button({ onError, onDone, before }: { onError: (m: string) => void; onDone?: (ok: boolean) => void; before?: () => Promise<unknown> }) {
  const pdf = usePdfDownload(onError)
  return (
    <>
      <button type="button" disabled={pdf.busy} onClick={() => { pdf.download('/print/labels', before).then((ok) => onDone?.(ok)) }}>{pdf.busy ? pdf.busyLabel : '下載 PDF'}</button>
      <output>{pdf.notice}</output>
    </>
  )
}

describe('usePdfDownload', () => {
  let m: Mounted
  beforeEach(() => { m = mount() })
  afterEach(() => { m.unmount(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('on Android downloads the attachment in place right in the tap, says it is being made, and clears when the server is done', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: ANDROID, maxTouchPoints: 5 })
    const assign = vi.spyOn(browser, 'assign').mockImplementation(() => {})
    let cookies = 'other=1'
    vi.spyOn(browser, 'cookie').mockImplementation(() => cookies)
    const open = vi.spyOn(window, 'open')
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    await m.render(<Button onError={vi.fn()} />)
    expect(m.container.querySelector('output')!.textContent).toBe('')
    await click(m.container.querySelector('button')!)

    expect(assign).toHaveBeenCalledOnce()
    const url = assign.mock.calls[0][0]
    expect(url).toMatch(/^\/api\/print\/pdf\?path=%2Fprint%2Flabels&token=[a-z0-9]{8,20}$/)
    expect(url).not.toContain('inline')
    expect(open).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
    const button = m.container.querySelector('button')!
    expect(button.disabled).toBe(true) // 不能連按
    expect(button.textContent).toBe('正在產生 PDF…')
    expect(m.container.querySelector('output')!.textContent).toBe(ANDROID_WAIT)

    cookies = `other=1; temple_pdf=${new URL(url, 'http://x').searchParams.get('token')}`
    await vi.waitFor(() => expect(button.disabled).toBe(false), { timeout: 2000 })
    expect(m.container.querySelector('output')!.textContent).toBe(ANDROID_DONE)
  })

  it('on Android over http to a non-local address also says to press 保留 when Chrome warns', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: ANDROID, maxTouchPoints: 5 })
    vi.stubGlobal('location', { ...window.location, protocol: 'http:', hostname: '100.106.146.124' })
    vi.spyOn(browser, 'assign').mockImplementation(() => {})
    vi.spyOn(browser, 'cookie').mockImplementation(() => '')
    await m.render(<Button onError={vi.fn()} />)
    await click(m.container.querySelector('button')!)
    expect(m.container.querySelector('output')!.textContent).toBe(`${ANDROID_WAIT}；${ANDROID_KEEP}`)
  })

  // review G5、N3：以前 iPhone 開了新分頁就當作成功，轉檔失敗也說「已下載」、顯示標記按鈕；按鈕也不停用，連點會開兩個分頁
  async function tapOnIphone(onError = vi.fn(), done = vi.fn()) {
    vi.stubGlobal('navigator', { ...navigator, userAgent: IPHONE, maxTouchPoints: 5 })
    const tab = { location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    let cookies = ''
    vi.spyOn(browser, 'cookie').mockImplementation(() => cookies)
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    await m.render(<Button onError={onError} onDone={done} />)
    expect(m.container.querySelector('output')!.textContent).toBe(IOS_HINT)
    await click(m.container.querySelector('button')!)
    await vi.waitFor(() => expect(tab.location.href).not.toBe(''))
    const token = new URL(tab.location.href, 'http://x').searchParams.get('token')!
    return { open, tab, token, fetchSpy, setCookies: (c: string) => { cookies = c } }
  }

  it('on an iPhone opens a tab right in the tap, points it at the inline PDF and waits for the server before saying it is open', async () => {
    const done = vi.fn()
    const { open, tab, token, fetchSpy, setCookies } = await tapOnIphone(vi.fn(), done)
    expect(open).toHaveBeenCalledExactlyOnceWith('', '_blank')
    expect(tab.location.href).toMatch(/^\/api\/print\/pdf\?path=%2Fprint%2Flabels&inline=true&token=[a-z0-9]{8,20}$/)
    expect(fetchSpy).not.toHaveBeenCalled()
    const button = m.container.querySelector('button')!
    expect(button.disabled).toBe(true)
    expect(m.container.querySelector('output')!.textContent).toBe(IOS_WAIT)
    await click(button)
    expect(open).toHaveBeenCalledOnce()
    setCookies(`temple_pdf=${token}`)
    await vi.waitFor(() => expect(button.disabled).toBe(false), { timeout: 2000 })
    expect(m.container.querySelector('output')!.textContent).toBe(IOS_DONE)
    expect(done).toHaveBeenCalledWith(true)
  })

  it('on an iPhone reports a failed conversion and does not count it as done', async () => {
    const onError = vi.fn()
    const done = vi.fn()
    const { token, setCookies } = await tapOnIphone(onError, done)
    setCookies(`x=1; temple_pdf_failed=${token}`)
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith(false), { timeout: 2000 })
    expect(onError).toHaveBeenCalledWith(PDF_FAILED)
    expect(m.container.querySelector('button')!.disabled).toBe(false)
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

  // review N4：先抓安燈卡 id 再轉檔，標記的名單才不會比 PDF 新
  it('on a computer finishes the before step before asking the server to convert', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: WINDOWS, maxTouchPoints: 0 })
    const order: string[] = []
    vi.stubGlobal('fetch', vi.fn(async () => { order.push('convert'); return new Response(new Blob(['%PDF'])) }))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const done = vi.fn()
    await m.render(<Button onError={vi.fn()} onDone={done} before={async () => { await new Promise((r) => setTimeout(r, 20)); order.push('ids') }} />)
    await click(m.container.querySelector('button')!)
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith(true))
    expect(order).toEqual(['ids', 'convert'])
  })

  it('does not convert when the before step fails', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: WINDOWS, maxTouchPoints: 0 })
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const onError = vi.fn()
    const done = vi.fn()
    await m.render(<Button onError={onError} onDone={done} before={() => Promise.reject(new Error('讀取安燈卡失敗'))} />)
    await click(m.container.querySelector('button')!)
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith(false))
    expect(onError).toHaveBeenCalledWith('讀取安燈卡失敗')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('pdfCookieState', () => {
  it('tells ready, failed and no news apart for this token only', () => {
    expect(pdfCookieState('a=1; temple_pdf=abc123XYZ', 'abc123XYZ')).toBe('ready')
    expect(pdfCookieState('temple_pdf_failed=abc123XYZ', 'abc123XYZ')).toBe('failed')
    expect(pdfCookieState('temple_pdf=other', 'abc123XYZ')).toBeNull()
  })
})

