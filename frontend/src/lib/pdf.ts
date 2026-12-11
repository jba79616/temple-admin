import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { errorOf } from '../api/client'

/** 伺服器把列印頁轉成 PDF 的網址。inline：iPhone 新分頁直接顯示；token：Android 在本頁下載，好了用 cookie 通知。 */
export function pdfUrl(printPath: string, opts: { inline?: boolean; token?: string } = {}): string {
  return `/api/print/pdf?path=${encodeURIComponent(printPath)}${opts.inline ? '&inline=true' : ''}${opts.token ? `&token=${opts.token}` : ''}`
}

export type PdfDevice = 'ios' | 'android' | 'desktop'

/** iPhone、iPad（iPadOS 送 Mac 的 UA，用觸控點數分辨）算 ios；Android 手機平板算 android；其他照電腦。 */
export function pdfDevice(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): PdfDevice {
  if (/Android/i.test(nav.userAgent)) return 'android'
  if (/iPhone|iPad|iPod/i.test(nav.userAgent)) return 'ios'
  return /Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1 ? 'ios' : 'desktop'
}

export function isPhoneOrTablet(nav?: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): boolean {
  return pdfDevice(nav) !== 'desktop'
}

/** 換頁與讀 cookie 抽出來，測試才換得掉（jsdom 不能真的換頁）。 */
export const browser = {
  assign: (url: string) => window.location.assign(url),
  cookie: () => document.cookie,
}

export const IOS_HINT = 'PDF 會在新分頁打開，按「分享」→「儲存到檔案」'
export const IOS_WAIT = '正在產生 PDF，約幾秒到十幾秒，好了會在新分頁顯示'
export const IOS_DONE = 'PDF 已在新分頁開啟，按「分享」→「儲存到檔案」'
export const PDF_FAILED = 'PDF 轉檔失敗，原因在新分頁；關掉新分頁再試一次，或改用列印頁'
export const ANDROID_WAIT = '正在產生 PDF，約幾秒到十幾秒，好了 Chrome 會跳出「已下載」'
export const ANDROID_DONE = 'PDF 已下載，在通知列或「檔案」→「下載」裡'
/** Chrome 對 http 網站（localhost 除外）的 PDF 下載一律提醒「不是安全連線、檔案可能遭竄改」，要按一下才保留；程式改不掉，只能先講清楚。 */
export const ANDROID_KEEP = '若 Chrome 說網站不安全、檔案可能遭竄改，按「保留」即可，檔案是完整的'
export const DESKTOP_KEEP = '若 Chrome 顯示「已禁止下載」：這是 Chrome 對 http 網站的提醒，在下載清單按「下載不安全的檔案」即可，檔案是完整的'

/** 網址是 http、又不是本機：Chrome 會對下載跳不安全提醒（Chromium insecure_download_blocking：http 且非 localhost，PDF 不在免提醒的副檔名裡）。 */
export function warnsOnDownload(loc: Pick<Location, 'protocol' | 'hostname'> = window.location): boolean {
  return loc.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]', '::1'].includes(loc.hostname)
}
const READY_COOKIE = 'temple_pdf'
/** 帶 token 的轉檔失敗時伺服器回的 cookie（iPhone 在新分頁看 PDF，本頁靠它知道失敗了） */
const FAILED_COOKIE = 'temple_pdf_failed'
const POLL_MS = 400
const GIVE_UP_MS = 180_000

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').replace(/[^a-z0-9]/gi, '').slice(0, 20)
}

type PdfResult = 'ready' | 'failed' | 'timeout'

/** 看伺服器回的 cookie：這個 token 的 PDF 好了、失敗了，或還沒消息。 */
export function pdfCookieState(cookies: string, token: string): PdfResult | null {
  const pairs = cookies.split(/;\s*/)
  if (pairs.includes(`${READY_COOKIE}=${token}`)) return 'ready'
  if (pairs.includes(`${FAILED_COOKIE}=${token}`)) return 'failed'
  return null
}

/**
 * 「下載 PDF」：
 * - 電腦：fetch 等伺服器轉完，用 blob 存檔（檔名照伺服器給的）。
 * - Android：點下去當下就在本頁導到 attachment 網址，算是使用者這次點擊觸發的真下載，Chrome 存進「下載」資料夾並跳通知；
 *   伺服器轉檔要幾秒，期間顯示「正在產生 PDF」，等伺服器回的 cookie 出現才收起，免得以為沒反應而連按。
 * - iPhone：點下去當下開新分頁（之後在那個分頁顯示 inline 的 PDF），iOS 沒有一般的下載資料夾，用分享存到檔案。
 *   本頁一樣等伺服器的 cookie：轉好才說「已開啟」並回傳 true，失敗或逾時回 false；等的期間按鈕停用，不會連開兩個分頁。
 * download 一定要在點擊的同一個事件裡呼叫（手機的動作不能晚於第一個 await）。
 *
 * before：轉檔前要先做的事（例如抓這批安燈卡的 id，之後標記已印）。電腦、iPhone 等它做完才開始轉檔，
 * 所以它看到的資料不會比 PDF 新；Android 要在點擊當下導頁，只能同時進行。它失敗就不轉檔、回傳 false。
 */
export function usePdfDownload(onError: (message: string) => void) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(() => (pdfDevice() === 'ios' ? IOS_HINT : null))
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  /** 等伺服器用 cookie 回報這個 token 的 PDF 好了或失敗；太久沒消息就放棄。 */
  function waitForServer(token: string): Promise<PdfResult> {
    const started = Date.now()
    return new Promise((resolve) => {
      timer.current = setInterval(() => {
        const state = pdfCookieState(browser.cookie(), token)
        if (!state && Date.now() - started < GIVE_UP_MS) return
        if (timer.current) clearInterval(timer.current)
        timer.current = null
        resolve(state ?? 'timeout')
      }, POLL_MS)
    })
  }

  async function prepare(before?: () => Promise<unknown>): Promise<boolean> {
    try {
      await before?.()
      return true
    } catch (e) {
      onError(e instanceof Error ? e.message : '讀取失敗')
      return false
    }
  }

  async function downloadOnAndroid(printPath: string, before?: () => Promise<unknown>): Promise<boolean> {
    const token = randomToken()
    setBusy(true)
    setNotice(warnsOnDownload() ? `${ANDROID_WAIT}；${ANDROID_KEEP}` : ANDROID_WAIT)
    browser.assign(pdfUrl(printPath, { token }))
    const [prepared, result] = await Promise.all([prepare(before), waitForServer(token)])
    setBusy(false)
    setNotice(result === 'ready' ? (warnsOnDownload() ? `${ANDROID_DONE}（若被 Chrome 擋下，按「保留」）` : ANDROID_DONE) : null)
    if (result === 'ready') toast.success(ANDROID_DONE)
    return prepared && result === 'ready'
  }

  async function downloadOnIphone(printPath: string, before?: () => Promise<unknown>): Promise<boolean> {
    // 分頁要在點擊當下開，才不會被擋；先空白，準備好再指到 PDF
    const tab = window.open('', '_blank')
    setBusy(true)
    setNotice(IOS_WAIT)
    if (!(await prepare(before))) {
      tab?.close()
      setBusy(false)
      setNotice(IOS_HINT)
      return false
    }
    const token = randomToken()
    const url = pdfUrl(printPath, { inline: true, token })
    // 新分頁被擋就在本頁開，按返回可回來
    if (tab) tab.location.href = url
    else browser.assign(url)
    const result = await waitForServer(token)
    setBusy(false)
    setNotice(result === 'ready' ? IOS_DONE : IOS_HINT)
    if (result === 'failed') onError(PDF_FAILED)
    return result === 'ready'
  }

  async function download(printPath: string, before?: () => Promise<unknown>): Promise<boolean> {
    if (busy) return false
    const device = pdfDevice()
    if (device === 'android') return downloadOnAndroid(printPath, before)
    if (device === 'ios') return downloadOnIphone(printPath, before)
    setBusy(true)
    try {
      if (!(await prepare(before))) return false
      await downloadPdf(printPath)
      if (warnsOnDownload()) toast.info(DESKTOP_KEEP, { duration: 10_000 })
      return true
    } catch (e) {
      onError(e instanceof Error ? e.message : 'PDF 轉檔失敗')
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, download, notice, busyLabel: pdfDevice() === 'desktop' ? '轉檔中…' : '正在產生 PDF…' }
}

/** 電腦版：請伺服器把列印頁轉成 PDF 後直接下載；檔名用後端給的 Content-Disposition。 */
export async function downloadPdf(printPath: string): Promise<void> {
  const url = pdfUrl(printPath)
  const res = await fetch(url, { credentials: 'same-origin' })
  if (!res.ok) throw await errorOf(res, url)
  const blob = await res.blob()
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = filenameOf(res.headers.get('Content-Disposition')) ?? 'print.pdf'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
}

function filenameOf(disposition: string | null): string | undefined {
  const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i)
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1])
    } catch {
      // 檔名編碼異常就落到預設檔名
    }
  }
  return disposition?.match(/filename="?([^";]+)"?/i)?.[1]
}
