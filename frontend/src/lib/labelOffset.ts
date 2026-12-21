import type { CSSProperties } from 'react'
import { CALIBRATION, LABELS } from '@/pages/print/layout'

/**
 * 帖子標籤的位置微調：整頁內容一起平移，單位 mm。y 正數往下、x 正數往右。
 * 存在後端 system_configs（label_offset_y / label_offset_x），所有電腦與伺服器轉 PDF 共用；範圍與小數位數跟後端 ConfigService 一致。
 */
export interface LabelOffset { y: number; x: number }

export const OFFSET_KEYS = { y: 'label_offset_y', x: 'label_offset_x' } as const
export const OFFSET_LIMIT = 10
/** 上下鍵一次加減的量 */
export const OFFSET_STEP = 0.5
export const ZERO_OFFSET: LabelOffset = { y: 0, x: 0 }

/** 打的字換成 mm：可帶正負號、最多小數一位、在 ±10 內；不合格就是 NaN。 */
export function parseOffset(text: string): number {
  const t = text.trim()
  if (!/^[+-]?(\d+(\.\d?)?|\.\d)$/.test(t)) return NaN
  const n = Number(t)
  return Math.abs(n) <= OFFSET_LIMIT ? n + 0 : NaN
}

/** 後端存的值；讀不懂（理論上不會）就當 0，不讓標籤亂跑。 */
export function offsetFromConfig(value: string | undefined): number {
  const n = parseOffset(value ?? '')
  return Number.isNaN(n) ? 0 : n
}

/** 上下鍵：加減 0.5，四捨五入到小數一位，夾在 min…10 內（位移 −10，邊緣安全距離 0）。 */
export function stepOffset(current: number, direction: 1 | -1, min = -OFFSET_LIMIT): number {
  const next = Math.round((current + direction * OFFSET_STEP) * 10) / 10
  return Math.min(OFFSET_LIMIT, Math.max(min, next)) + 0
}

/**
 * 邊緣安全距離（mm）：第 1 排、第 9 排的內容離紙張上緣／下緣至少要這麼遠（避開印表機印不到的邊）。
 * 存在 system_configs 的 label_edge_margin，範圍 0–10、最多小數一位，跟後端 ConfigService 一致；預設 7。
 */
export const EDGE_KEY = 'label_edge_margin'
export const EDGE_DEFAULT = 7
export const EDGE_MIN = 0

/** 打的字換成 mm：0–10、最多小數一位；不合格就是 NaN。 */
export function parseEdge(text: string): number {
  const t = text.trim()
  if (!/^(\d+(\.\d?)?|\.\d)$/.test(t)) return NaN
  const n = Number(t)
  return n <= OFFSET_LIMIT ? n + 0 : NaN
}

export const EDGE_HINT = `邊緣安全距離請填 0 到 ${OFFSET_LIMIT} 的公釐數，最多小數一位`

/** 後端存的值；沒有或讀不懂就用預設 7mm。 */
export function edgeFromConfig(value: string | undefined): number {
  const n = parseEdge(value ?? '')
  return Number.isNaN(n) ? EDGE_DEFAULT : n
}

/** 輸入框裡的寫法：3、-2.5、0。 */
export function offsetText(n: number): string {
  return String(n + 0)
}

/** 印在紙上的寫法，一律帶正負號與一位小數：+3.0、-2.0、+0.0。 */
export function signedMm(n: number): string {
  const v = Math.round(n * 10) / 10 + 0
  return `${v < 0 ? '-' : '+'}${Math.abs(v).toFixed(1)}`
}

export function isZeroOffset(o: LabelOffset): boolean {
  return o.y === 0 && o.x === 0
}

/**
 * 套在整頁內容上的平移；位移 0 時不加任何樣式，版面（與轉出的 PDF）跟沒有這個功能時一模一樣。
 * 用 transform 不用 margin：不改變每格大小與排版，也不會把內容擠到下一頁；超出紙張的部分由外層裁掉。
 */
export function shiftStyle(o: LabelOffset): CSSProperties | undefined {
  return isZeroOffset(o) ? undefined : { transform: `translate(${o.x}mm, ${o.y}mm)` }
}

/** 刻度：-6…+6，數字就是「要填的位移」（往下、往右為正）。 */
export interface Tick { value: number; label: string; /** 刻度在紙上的位置（mm，未平移）：直尺是 y、橫尺是 x */ at: number; zero: boolean }

export function tickLabel(value: number): string {
  return value === 0 ? '0' : value > 0 ? `+${value}` : `-${-value}`
}

function ticksAround(at: number): Tick[] {
  const r = CALIBRATION.reach
  return Array.from({ length: 2 * r + 1 }, (_, i) => i - r).map((value) => ({ value, label: tickLabel(value), at: at + value, zero: value === 0 }))
}

/** 直尺：量橫撕線（第 1–2 排之間到第 8–9 排之間），放在左右兩欄的中間。 */
export interface VerticalRuler { tearY: number; x: number; ticks: Tick[] }
/** 橫尺：量中間的直撕線，放在指定那幾排的中間高度。 */
export interface HorizontalRuler { tearX: number; y: number; row: number; ticks: Tick[] }

export function calibrationRulers(): { vertical: VerticalRuler[]; horizontal: HorizontalRuler[] } {
  const rows = LABELS.perPage / LABELS.columns
  const tears = Array.from({ length: rows - 1 }, (_, i) => (i + 1) * LABELS.cellHeight)
  const columnCenters = Array.from({ length: LABELS.columns }, (_, c) => (c + 0.5) * LABELS.cellWidth)
  const vertical = tears.flatMap((tearY) => columnCenters.map((x) => ({ tearY, x, ticks: ticksAround(tearY) })))
  const tearX = LABELS.cellWidth
  const horizontal = CALIBRATION.crossRows.map((row) => ({ tearX, row, y: (row - 0.5) * LABELS.cellHeight, ticks: ticksAround(tearX) }))
  return { vertical, horizontal }
}
