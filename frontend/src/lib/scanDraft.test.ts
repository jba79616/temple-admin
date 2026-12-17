import { describe, expect, it } from 'vitest'
import type { BoxResult, DraftDetail, RowResult } from '../api/types'
import { boxMarks, draftCells, ganzhiFromInput, newMemberDraft, newMemberInput, newSlots } from './scanDraft'

const r = { x: 1, y: 2, w: 8, h: 8 }
const box = (lightTypeId: number, state: BoxResult['state'], reason: string | null = null): BoxResult => ({ lightTypeId, state, reason, dark: 0, rect: r })
const row = (memberId: number | null, boxes: BoxResult[], extra: Partial<RowResult> = {}): RowResult =>
  ({ memberId, newSlot: null, boxes, ink: null, area: null, ...extra })

function draft(pages: { rows: RowResult[]; duplicate?: boolean }[]): DraftDetail {
  return {
    summary: { id: 1, householdId: 1, householdNumber: 7, headName: '王', year: 2027, status: 'PENDING', orderId: null, pages: pages.length, pageTotal: pages.length,
      missingPages: [], duplicatePages: 0, manual: false, checked: 0, uncertain: 0, newRowsWithInk: 0, baguaWritten: 0, warnings: [] },
    batchId: 3, formDate: '2027-01-05', existingOrders: [], prevId: null, nextId: null, position: 1, total: 1,
    pages: pages.map((p, i) => ({ pageId: 10 + i, pageIndex: i + 1, pageNo: i + 1, pageTotal: pages.length, kind: 'GENERAL', aligned: true, manual: false, duplicate: !!p.duplicate, hasImage: true, rows: p.rows })),
  }
}

describe('draftCells', () => {
  it('ticks what the form ticked, keeps this year\'s lamps as they are, and never cancels an unticked lamp', () => {
    const d = draft([{ rows: [row(11, [box(1, 'CHECKED'), box(2, 'EMPTY'), box(3, 'UNCERTAIN', 'cross')]), row(12, [box(1, 'EMPTY'), box(2, 'CHECKED'), box(3, 'EMPTY')])] }])
    // 12 今年已經在櫃台安了光明（單子上沒勾）和文昌（單子上也勾了）
    const { cells, uncertain, checked } = draftCells(d, [{ memberId: 12, lightTypeId: 1, unitPrice: 300 }, { memberId: 12, lightTypeId: 2, unitPrice: 300 }])
    expect(cells).toEqual({ '11:1': 'add', '12:1': 'existing', '12:2': 'existing' })
    expect([...uncertain]).toEqual(['11:3'])
    expect([...checked]).toEqual(['11:1', '12:2'])
  })

  it('ignores a page scanned twice', () => {
    const d = draft([{ rows: [row(11, [box(1, 'EMPTY')])] }, { rows: [row(11, [box(1, 'CHECKED')])], duplicate: true }])
    expect(draftCells(d, []).cells).toEqual({})
    expect(boxMarks(d)).toHaveLength(2)
  })
})

describe('new members', () => {
  it('lists blank rows that have handwriting or ticks, with the ticked lamps', () => {
    const d = draft([{ rows: [
      row(null, [box(1, 'CHECKED'), box(2, 'UNCERTAIN'), box(3, 'EMPTY')], { newSlot: 1, ink: true, area: r }),
      row(null, [box(1, 'EMPTY'), box(2, 'EMPTY'), box(3, 'EMPTY')], { newSlot: 2, ink: false, area: r }),
    ] }])
    const slots = newSlots(d)
    expect(slots.map((s) => s.slot)).toEqual([1])
    expect(newMemberDraft(slots[0])).toMatchObject({ lamps: [1], uncertain: [2] })
  })

  it('reads the birth year as 干支, ROC year or western year', () => {
    expect(ganzhiFromInput('甲子')).toEqual({ ganzhi: '甲子', fromYear: null })
    expect(ganzhiFromInput('74')).toEqual({ ganzhi: '乙丑', fromYear: 1985 })
    expect(ganzhiFromInput('民國74年')).toEqual({ ganzhi: '乙丑', fromYear: 1985 })
    expect(ganzhiFromInput('1985')).toEqual({ ganzhi: '乙丑', fromYear: 1985 })
    expect(ganzhiFromInput('')).toEqual({ ganzhi: '', fromYear: null })
    expect(ganzhiFromInput('甲')).toBeNull()
  })

  it('turns a typed new member into the API shape and explains mistakes', () => {
    const base = { name: '王小明', gender: 'M' as const, ganzhi: '74', leap: false, month: '3', day: '8', hour: '午', lamps: [1], uncertain: [] }
    expect(newMemberInput(base)).toEqual({ name: '王小明', gender: 'M', birthGanzhi: '乙丑', birthMonth: 3, birthMonthIsLeap: false, birthDay: 8,
      birthHourBranch: '午', lightTypeIds: [1] })
    expect(newMemberInput({ ...base, month: '', day: '', hour: '', ganzhi: '' })).toMatchObject({ birthGanzhi: null, birthMonth: null, birthDay: null, birthHourBranch: null })
    expect(newMemberInput({ ...base, name: ' ' })).toBe('新成員要有姓名')
    expect(newMemberInput({ ...base, month: '13' })).toContain('月份')
    expect(newMemberInput({ ...base, hour: 'xx' })).toContain('時辰')
  })
})
