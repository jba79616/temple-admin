import { LABELS, PT_MM } from '@/pages/print/layout'

const L = LABELS
const ROWS = L.perPage / L.columns

/** 每格內容（郵遞區號＋地址＋姓名整組）的墨跡上下界，從格子頂端量（mm），還沒套任何位移。 */
export interface LabelInk { top: number; bottom: number }

/**
 * 照 LabelsPrint 的排法算：上內距 → 地址框（固定兩行高，第一行和郵遞區號同一條 15pt 基線）→ 空 5pt → 姓名一行。
 * 行框照字型 hhea 上下量排、行距多出來的平均分在上下；墨跡用字型裡最高、最低的字（見 LABELS.inkAscentEm）。
 * 上界用 15pt 算：郵遞區號固定 15pt，地址縮字時墨跡只會更低。
 */
export function labelInk(): LabelInk {
  const box = L.fontAscentEm + L.fontDescentEm
  const baseline = (top: number, sizePt: number, lineHeight: number) => top + ((lineHeight - box) / 2 + L.fontAscentEm) * sizePt * PT_MM
  const firstLine = baseline(L.cellPaddingTop, L.addrPt, L.addrLineHeight)
  const nameTop = L.cellPaddingTop + L.addrLines * L.addrLineHeight * L.addrPt * PT_MM + L.nameMarginTopPt * PT_MM
  const nameLine = baseline(nameTop, L.namePt, L.nameLineHeight)
  return { top: firstLine - L.inkAscentEm * L.addrPt * PT_MM, bottom: nameLine + L.inkDescentEm * L.namePt * PT_MM }
}

/** 第 1 排往下、第 9 排往上要移多少（mm，都是正數）與移完的結果。 */
export interface EdgeShift {
  /** 實際移動量（mm）：整數個 CSS px 進位，保證夠 */
  mm: number
  /** 同一個移動量，單位 CSS px（1px＝25.4/96mm） */
  px: number
  /** 為了離紙邊夠遠需要的量；比 mm 大表示被貼紙格擋住了 */
  want: number
  /** 被貼紙格擋住、離紙邊達不到安全距離 */
  capped: boolean
  /** 移完後內容離紙張上緣（第 1 排）或下緣（第 9 排）多遠 */
  paper: number
  /** 移完後內容離這張貼紙的上緣（第 1 排）或下緣（第 9 排）多遠 */
  cell: number
}

/** 1 CSS px（mm）。Chrome 把每行基線對齊到整數 px，移動量也取整數 px，整組（郵遞區號、地址、姓名）才會移一樣多、行距不變 */
const PX = 25.4 / 96

/**
 * 移動量＝max(0, 安全距離 − 目前距離)，進位到整數 px；目前距離已含整頁上下位移 offsetY（正數往下）。
 * 第 1 排最多移到內容底碰到格子的框，第 9 排最多把上內距用完（內容頂碰到格子的框之前），內容都留在 33mm 的貼紙格內。
 */
export function edgeShifts(margin: number, offsetY: number, ink: LabelInk = labelInk()): { top: EdgeShift; bottom: EdgeShift } {
  const make = (distance: number, cap: number, toCell: number): EdgeShift => {
    const want = Math.max(0, margin - distance)
    const px = Math.min(Math.max(0, Math.ceil(want / PX - 1e-6)), Math.floor(cap / PX + 1e-6))
    const mm = px * PX
    return { mm, px, want, capped: mm < want - 1e-6, paper: distance + mm, cell: toCell + mm }
  }
  const topCap = L.cellHeight - L.cellBorder - ink.bottom
  const bottomCap = Math.min(L.cellPaddingTop, ink.top - L.cellBorder)
  return {
    top: make(ink.top + offsetY, topCap, ink.top),
    bottom: make(L.cellHeight - ink.bottom - offsetY, bottomCap, L.cellHeight - ink.bottom),
  }
}

/** 這一格（頁內第 index 張）的上內距：第 1 排加上往下移的量、第 9 排減掉往上移的量，其他排不變。 */
export function cellPaddingTop(index: number, shifts: { top: EdgeShift; bottom: EdgeShift }): number {
  const row = Math.floor(index / L.columns)
  if (row === 0) return round(L.cellPaddingTop + shifts.top.mm)
  if (row === ROWS - 1) return round(L.cellPaddingTop - shifts.bottom.mm)
  return L.cellPaddingTop
}

/** 寫進 CSS 的 mm 取到小數四位（誤差 0.0001mm，遠小於 Chrome 排版的 1/64px） */
const round = (n: number) => Math.round(n * 10000) / 10000
