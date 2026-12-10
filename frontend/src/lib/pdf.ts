import { useState } from 'react'
import { errorOf } from '../api/client'

/** 伺服器把列印頁轉成 PDF 的網址；inline 是給手機在新分頁直接開。 */
export function pdfUrl(printPath: string, inline = false): string {
  return `/api/print/pdf?path=${encodeURIComponent(printPath)}${inline ? '&inline=true' : ''}`
}

/**
 * 手機與平板（iPhone、iPad、Android）：等伺服器轉完才用 blob 觸發下載，在 iOS Safari 常常沒反應
 * （已經不算使用者點擊、blob 連結的 download 屬性也不穩），所以改成點下去當下就開新分頁到 PDF 網址，
 * 交給瀏覽器內建的 PDF 檢視器或下載。
 */
export function isPhoneOrTablet(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean {
  if (/iPhone|iPad|iPod|Android/i.test(nav.userAgent)) return true
  // iPadOS 的 Safari 預設送桌面版 UA（Macintosh），用觸控點數分辨
  return /Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1
}

export function usePdfDownload(onError: (message: string) => void) {
  const [busy, setBusy] = useState(false)

  /** 一定要在點擊的同一個事件裡呼叫（手機開新分頁不能晚於第一個 await）。 */
  async function download(printPath: string): Promise<boolean> {
    if (busy) return false
    if (isPhoneOrTablet()) {
      const url = pdfUrl(printPath, true)
      // 新分頁被擋就在本頁開，手機上按返回可回來
      if (!window.open(url, '_blank')) window.location.assign(url)
      return true
    }
    setBusy(true)
    try {
      await downloadPdf(printPath)
      return true
    } catch (e) {
      onError(e instanceof Error ? e.message : 'PDF 轉檔失敗')
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, download }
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
