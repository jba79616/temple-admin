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
const POLL_MS = 400
const GIVE_UP_MS = 180_000

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').replace(/[^a-z0-9]/gi, '').slice(0, 20)
}

/**
 * 「下載 PDF」：
 * - 電腦：fetch 等伺服器轉完，用 blob 存檔（檔名照伺服器給的）。
 * - Android：點下去當下就在本頁導到 attachment 網址，算是使用者這次點擊觸發的真下載，Chrome 存進「下載」資料夾並跳通知；
 *   伺服器轉檔要幾秒，期間顯示「正在產生 PDF」，等伺服器回的 cookie 出現才收起，免得以為沒反應而連按。
 * - iPhone：點下去當下開新分頁顯示 PDF（inline），iOS 沒有一般的下載資料夾，用分享存到檔案；旁邊有一行提示。
 * download 一定要在點擊的同一個事件裡呼叫（手機的動作不能晚於第一個 await）。
 */
export function usePdfDownload(onError: (message: string) => void) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(() => (pdfDevice() === 'ios' ? IOS_HINT : null))
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  function downloadOnAndroid(printPath: string): Promise<boolean> {
    const token = randomToken()
    setBusy(true)
    setNotice(warnsOnDownload() ? `${ANDROID_WAIT}；${ANDROID_KEEP}` : ANDROID_WAIT)
    browser.assign(pdfUrl(printPath, { token }))
    const started = Date.now()
    return new Promise((resolve) => {
      timer.current = setInterval(() => {
        const ready = browser.cookie().split(/;\s*/).includes(`${READY_COOKIE}=${token}`)
        if (!ready && Date.now() - started < GIVE_UP_MS) return
        if (timer.current) clearInterval(timer.current)
        timer.current = null
        setBusy(false)
        setNotice(ready ? (warnsOnDownload() ? `${ANDROID_DONE}（若被 Chrome 擋下，按「保留」）` : ANDROID_DONE) : null)
        if (ready) toast.success(ANDROID_DONE)
        resolve(ready)
      }, POLL_MS)
    })
  }

  async function download(printPath: string): Promise<boolean> {
    if (busy) return false
    const device = pdfDevice()
    if (device === 'android') return downloadOnAndroid(printPath)
    if (device === 'ios') {
      const url = pdfUrl(printPath, { inline: true })
      // 新分頁被擋就在本頁開，按返回可回來
      if (!window.open(url, '_blank')) browser.assign(url)
      return true
    }
    setBusy(true)
    try {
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

  return { busy, download, notice, busyLabel: pdfDevice() === 'android' ? '正在產生 PDF…' : '轉檔中…' }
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
