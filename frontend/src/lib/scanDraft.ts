import type { BoxState, DraftDetail, NewMemberInput, PaperRectView, RecordView, RowResult } from '@/api/types'
import { cellKey, cellsFromRecords, type Cells } from './cells'
import { BRANCHES, ganzhiOfYear, isValidGanzhi } from './roc'
import { parseHour } from './member'

/** 一張掃描頁上框的判讀，給左邊的圖畫框（paper 座標 mm） */
export interface BoxMark { key: string | null; state: BoxState; reason: string | null; rect: PaperRectView; pageId: number }

/** 判讀出不確定的原因（白話） */
export const REASON: Record<string, string> = {
  faint: '很淡或很小', cross: '打叉', filled: '塗黑', strike: '劃掉', scribble: '塗改', missing: '框不在圖上',
}

/** 不算重複掃描的頁（同一頁掃兩次用先掃到的） */
export const usedPages = (d: DraftDetail) => d.pages.filter((p) => !p.duplicate)

/**
 * 確認畫面的起始矩陣：今年已安的是「已安」；單子上勾了、今年還沒安的帶成「本次新增」。
 * 去年有安、這次沒勾的就是今年不新增（今年的狀態表本來就是空的）；已安但沒勾的不會自動取消。
 * uncertain 是判讀不確定的格子（畫面標黃，交給人決定，預設不勾）。
 */
export function draftCells(d: DraftDetail, records: RecordView[]): { cells: Cells; uncertain: Set<string>; checked: Set<string> } {
  const cells = cellsFromRecords(records)
  const uncertain = new Set<string>()
  const checked = new Set<string>()
  for (const page of usedPages(d)) {
    for (const row of page.rows) {
      if (row.memberId == null) continue
      for (const b of row.boxes) {
        const key = cellKey(row.memberId, b.lightTypeId)
        if (b.state === 'CHECKED') {
          checked.add(key)
          if (cells[key] === undefined) cells[key] = 'add'
        } else if (b.state === 'UNCERTAIN') {
          uncertain.add(key)
        }
      }
    }
  }
  return { cells, uncertain, checked }
}

/** 每頁畫在圖上的框 */
export function boxMarks(d: DraftDetail): BoxMark[] {
  return d.pages.flatMap((p) => p.rows.flatMap((row) => row.boxes.map((b) => ({
    key: row.memberId != null ? cellKey(row.memberId, b.lightTypeId) : null, state: b.state, reason: b.reason, rect: b.rect, pageId: p.pageId,
  }))))
}

/** 八卦轉運斗單上有寫斗型編號的成員（確認畫面放大給人看，按 B 選斗型） */
export interface BaguaWritten { pageId: number; memberId: number; area: PaperRectView | null }

export function baguaWritten(d: DraftDetail): BaguaWritten[] {
  return usedPages(d).filter((p) => p.kind === 'BAGUA').flatMap((p) => p.rows
    .filter((r) => r.memberId != null && r.ink)
    .map((r) => ({ pageId: p.pageId, memberId: r.memberId as number, area: r.area })))
}

/** 新成員空白列：有手寫或有勾的才列出來給櫃台打字 */
export interface NewSlot { pageId: number; slot: number; area: PaperRectView | null; ink: boolean; boxes: RowResult['boxes'] }

export function newSlots(d: DraftDetail): NewSlot[] {
  return usedPages(d).flatMap((p) => p.rows
    .filter((r) => r.newSlot != null && (r.ink || r.boxes.some((b) => b.state !== 'EMPTY')))
    .map((r) => ({ pageId: p.pageId, slot: r.newSlot as number, area: r.area, ink: !!r.ink, boxes: r.boxes })))
}

/** 櫃台照手寫打的一位新成員 */
export interface NewMemberDraft {
  name: string
  gender: 'M' | 'F'
  ganzhi: string
  leap: boolean
  month: string
  day: string
  hour: string
  /** 要安的燈種 id */
  lamps: number[]
  /** 判讀不確定、要人看的燈種 id */
  uncertain: number[]
}

export function newMemberDraft(slot: NewSlot): NewMemberDraft {
  return {
    name: '', gender: 'M', ganzhi: '', leap: false, month: '', day: '', hour: '',
    lamps: slot.boxes.filter((b) => b.state === 'CHECKED').map((b) => b.lightTypeId),
    uncertain: slot.boxes.filter((b) => b.state === 'UNCERTAIN').map((b) => b.lightTypeId),
  }
}

/**
 * 干支欄：打干支照用；打民國年（2～3 位數）或西元年（4 位數）換成那一年的干支。
 * 回傳 null 表示看不懂。年初（農曆正月前）出生的人要用前一年，畫面會提醒。
 */
export function ganzhiFromInput(raw: string): { ganzhi: string; fromYear: number | null } | null {
  const text = raw.trim().replace(/年$/, '')
  if (text === '' || text === '吉') return { ganzhi: '', fromYear: null }
  if (isValidGanzhi(text)) return { ganzhi: text, fromYear: null }
  const m = /^(?:民國)?(\d{2,4})$/.exec(text)
  if (!m) return null
  const n = Number(m[1])
  const year = m[1].length === 4 ? n : n + 1911
  if (year < 1900 || year > 2100) return null
  return { ganzhi: ganzhiOfYear(year), fromYear: year }
}

/** 打好的新成員 → API；姓名空白的不送。錯誤回傳說明。 */
export function newMemberInput(m: NewMemberDraft): NewMemberInput | string {
  const name = m.name.trim()
  if (!name) return '新成員要有姓名'
  const g = ganzhiFromInput(m.ganzhi)
  if (g === null) return `${name} 的生年看不懂（請打干支，例如「甲子」，或民國年）`
  const month = m.month.trim() === '' ? null : Number(m.month)
  const day = m.day.trim() === '' ? null : Number(m.day)
  if (month !== null && !(Number.isInteger(month) && month >= 1 && month <= 12)) return `${name} 的月份要在 1 到 12`
  if (day !== null && !(Number.isInteger(day) && day >= 1 && day <= 30)) return `${name} 的日要在 1 到 30（農曆）`
  const hour = parseHour(m.hour)
  if (hour === undefined) return `${name} 的時辰看不懂（請打地支，例如「午」，或鐘點）`
  return {
    name, gender: m.gender, birthGanzhi: g.ganzhi || null, birthMonth: month, birthMonthIsLeap: m.leap && month !== null, birthDay: day,
    birthHourBranch: hour && BRANCHES.includes(hour) ? hour : null, lightTypeIds: m.lamps,
  }
}
