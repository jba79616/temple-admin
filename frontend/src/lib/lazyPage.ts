import { lazy, type ComponentType } from 'react'

const KEY = 'temple.staleChunkReloadAt'
/** 重新整理後這段時間內又載入失敗，就不再重整（避免伺服器真的壞掉時一直重整），改顯示錯誤畫面。 */
const RETRY_WINDOW_MS = 10_000

/** 換頁、重新整理抽出來，測試才換得掉。 */
export const page = {
  reload: () => window.location.reload(),
  now: () => Date.now(),
}

/** 動態載入的檔不見了（部署新版後舊檔名 404）或網路斷了。各瀏覽器訊息不同。 */
export function isChunkLoadError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e)
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Failed to fetch/i.test(msg)
}

/** 重新整理拿新版；10 秒內已經重整過就回 false，交給錯誤畫面。 */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY))
    if (last && page.now() - last < RETRY_WINDOW_MS) return false
    sessionStorage.setItem(KEY, String(page.now()))
  } catch {
    return false
  }
  page.reload()
  return true
}

/**
 * 另外切檔的頁面（列印頁、管理頁）。部署新版後，還開著舊版的分頁在站內點進這些頁，舊檔名已經 404：
 * 自動重新整理一次載入新版，重整中畫面停在「載入中…」；重整後還是失敗才丟出錯誤，由路由的錯誤畫面處理。
 */
export function lazyPage<T extends ComponentType<object>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch((e: unknown) => {
    if (isChunkLoadError(e) && reloadForNewVersion()) return new Promise<{ default: T }>(() => {})
    throw e
  }))
}
