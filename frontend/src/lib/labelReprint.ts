import { useCallback, useEffect, useState } from 'react'
import { LABELS } from '@/pages/print/layout'

/**
 * 帖子標籤「補印印壞的」：在整份標籤（同年度、同排序）上標記印壞的幾張，只把那幾張排在新的一張貼紙上重印。
 * 標記只存在這台電腦的瀏覽器（localStorage，每個年度一份），不寫資料庫；伺服器轉 PDF 看不到 localStorage，
 * 所以「只印標記的」頁把收件人 id 與起始格寫在網址裡（/print/labels?only=12.34.56&start=5）。
 */

const L = LABELS
const ROWS = L.perPage / L.columns

/** 一張標籤在整份裡的位置；page、row、cell 都從 1 算，跟紙上數的一樣。 */
export interface LabelPosition {
  page: number
  /** 第幾排（1–9） */
  row: number
  side: 'left' | 'right'
  /** 這頁的第幾格（1–18，左到右、上到下） */
  cell: number
}

/** 整份裡第 index 張（從 0 算）印在第幾頁、第幾排、左或右。 */
export function labelPosition(index: number): LabelPosition {
  const inPage = index % L.perPage
  return { page: Math.floor(index / L.perPage) + 1, row: Math.floor(inPage / L.columns) + 1, side: inPage % L.columns === 0 ? 'left' : 'right', cell: inPage + 1 }
}

export const SIDE_TEXT = { left: '左', right: '右' } as const

/** 「第 3 頁 第 1 排 左」 */
export function positionText(p: LabelPosition): string {
  return `第 ${p.page} 頁 第 ${p.row} 排 ${SIDE_TEXT[p.side]}`
}

/** 這頁第 cell 格（1–18）是第幾排、左或右，例如「第 3 排 左」。 */
export function cellText(cell: number): string {
  const p = labelPosition(cell - 1)
  return `第 ${p.row} 排 ${SIDE_TEXT[p.side]}`
}

export const START_CELLS = Array.from({ length: L.perPage }, (_, i) => i + 1)
export { ROWS as LABEL_ROWS }

/** 起始格：1–18 的整數，其他（沒填、亂填）都當 1。 */
export function parseStart(text: string | null): number {
  const n = Number(text)
  return Number.isInteger(n) && n >= 1 && n <= L.perPage ? n : 1
}

/** 網址裡的 id 清單：用「.」隔開（PdfService 的 query 只收英數、._-%&=，逗號不行）。 */
export function encodeIds(ids: readonly number[]): string {
  return ids.join('.')
}

/** 讀網址或 localStorage 的 id：只留正整數、去重，保持原順序。 */
export function parseIds(text: string | null | undefined): number[] {
  const seen = new Set<number>()
  for (const part of (text ?? '').split(/[.,\s]+/)) {
    const n = Number(part)
    if (part !== '' && Number.isSafeInteger(n) && n > 0) seen.add(n)
  }
  return [...seen]
}

/** 只印標記的那一頁：標記依整份的順序排、從 start 格開始。 */
export function reprintPath(ids: readonly number[], start: number): string {
  return `/print/labels?only=${encodeIds(ids)}${start > 1 ? `&start=${start}` : ''}`
}

/**
 * 網址太長時伺服器（Tomcat 預設請求列 8KB）會拒絕轉 PDF；標記大概幾十張用不到這麼長。
 * 抓 6000 字元（約 1000 張）當上限，超過就請主人直接印整份。
 */
export const MAX_REPRINT_PATH = 6000

/**
 * 只印標記的：先空 start−1 格，再把標記的依整份的順序（rows 已排好）排滿；null 是留空的格子。
 * 回傳 slots 與找不到的 id（名單裡刪掉、暫停或改成國外的）。
 */
export function reprintSlots<T extends { id: number }>(rows: readonly T[], ids: readonly number[], start: number): { slots: (T | null)[]; missing: number[] } {
  const wanted = new Set(ids)
  const picked = rows.filter((r) => wanted.has(r.id))
  const found = new Set(picked.map((r) => r.id))
  return { slots: [...Array<null>(Math.max(0, start - 1)).fill(null), ...picked], missing: ids.filter((id) => !found.has(id)) }
}

/** 把格子切成一頁一頁（每頁 18 格）。 */
export function paginate<T>(slots: readonly T[]): T[][] {
  const pages: T[][] = []
  for (let i = 0; i < slots.length; i += L.perPage) pages.push(slots.slice(i, i + L.perPage))
  return pages
}

/** localStorage 的 key：每個年度一份（year 是西元年，跟設定 current_year 一樣）。 */
export function marksKey(year: number): string {
  return `labels.reprint.${year}`
}

export function loadMarks(year: number, storage: Pick<Storage, 'getItem'> = localStorage): number[] {
  try {
    const raw = storage.getItem(marksKey(year))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parseIds(parsed.join('.')) : []
  } catch {
    return []
  }
}

export function saveMarks(year: number, ids: readonly number[], storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage): void {
  try {
    if (ids.length === 0) storage.removeItem(marksKey(year))
    else storage.setItem(marksKey(year), JSON.stringify(ids))
  } catch {
    // 私密視窗存不了就只記在這次畫面
  }
}

/** 這個年度的標記：改了馬上存回 localStorage；換年度時重讀那年的。 */
export function useLabelMarks(year: number) {
  const [state, setState] = useState(() => ({ year, ids: loadMarks(year) }))
  const ids = state.year === year ? state.ids : loadMarks(year)
  useEffect(() => {
    if (state.year !== year) setState({ year, ids: loadMarks(year) })
  }, [state.year, year])

  // 另一個分頁（帖子名單 ↔ 標籤頁）改了標記就跟著重讀，兩邊看到的永遠是同一份
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === marksKey(year)) setState({ year, ids: loadMarks(year) })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [year])

  const update = useCallback((next: (prev: number[]) => number[]) => {
    setState((prev) => {
      const base = prev.year === year ? prev.ids : loadMarks(year)
      const ids = next(base)
      saveMarks(year, ids)
      return { year, ids }
    })
  }, [year])

  return {
    ids,
    toggle: useCallback((id: number) => update((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])), [update]),
    add: useCallback((id: number) => update((prev) => (prev.includes(id) ? prev : [...prev, id])), [update]),
    remove: useCallback((...gone: number[]) => update((prev) => prev.filter((x) => !gone.includes(x))), [update]),
    clear: useCallback(() => update(() => []), [update]),
    /** 復原「全部清除」：把清掉的放回去，清除後才新標的也留著 */
    restore: useCallback((ids: readonly number[]) => update((prev) => [...ids, ...prev.filter((x) => !ids.includes(x))]), [update]),
  }
}

export type LabelMarks = ReturnType<typeof useLabelMarks>

