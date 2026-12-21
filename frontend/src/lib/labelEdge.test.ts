import { describe, expect, it } from 'vitest'
import { LABELS } from '@/pages/print/layout'
import { cellPaddingTop, edgeShifts, labelInk } from './labelEdge'
import { EDGE_DEFAULT, edgeFromConfig, parseEdge, stepOffset } from './labelOffset'

describe('每格內容的上下界', () => {
  it('第一行墨跡頂端離格子上緣約 5.06mm、姓名墨跡底端離下緣約 5.27mm（字型裡最高、最低的字）', () => {
    const ink = labelInk()
    expect(ink.top).toBeCloseTo(5.055, 2)
    expect(LABELS.cellHeight - ink.bottom).toBeCloseTo(5.275, 2)
  })
})

describe('邊緣安全距離', () => {
  const ink = labelInk()
  const bottomGap = LABELS.cellHeight - ink.bottom

  it('移動量＝安全距離 − 目前距離，進位到整數 px（整組行距不變），移完離紙邊至少安全距離，仍在貼紙格內', () => {
    const px = 25.4 / 96
    const { top, bottom } = edgeShifts(7, 0)
    expect(top.px).toBe(Math.ceil((7 - ink.top) / px))
    expect(top.mm).toBeCloseTo(top.px * px, 9)
    expect(top.paper).toBeGreaterThanOrEqual(7)
    expect(top.paper).toBeLessThan(7 + px)
    expect(bottom.px).toBe(Math.ceil((7 - bottomGap) / px))
    expect(bottom.paper).toBeGreaterThanOrEqual(7)
    expect(bottom.paper).toBeLessThan(7 + px)
    // 第 1 排往下移後，內容底端離這張貼紙下緣；第 9 排往上移後，內容頂端離貼紙上緣
    expect(ink.bottom + top.mm).toBeLessThan(LABELS.cellHeight - LABELS.cellBorder)
    expect(ink.top - bottom.mm).toBeGreaterThan(LABELS.cellBorder)
    expect(top.capped || bottom.capped).toBe(false)
  })

  it('目前距離已經夠就不動；0 也不動', () => {
    expect(edgeShifts(5, 0).top.mm).toBe(0)
    expect(edgeShifts(5, 0).bottom.mm).toBe(0)
    expect(edgeShifts(0, 0).top.mm).toBe(0)
  })

  it('跟上下位移疊加：整頁往下 1mm，第一排少移、最後一排多移約 1mm（差在 1px 內），離紙邊一樣是安全距離', () => {
    const base = edgeShifts(7, 0)
    const down = edgeShifts(7, 1)
    expect(Math.abs(down.top.mm - (base.top.mm - 1))).toBeLessThan(25.4 / 96)
    expect(Math.abs(down.bottom.mm - (base.bottom.mm + 1))).toBeLessThan(25.4 / 96)
    expect(down.top.paper).toBeGreaterThanOrEqual(7)
    expect(down.bottom.paper).toBeGreaterThanOrEqual(7)
    // 往上 2mm：第一排要多移
    expect(Math.abs(edgeShifts(7, -2).top.mm - (base.top.mm + 2))).toBeLessThan(25.4 / 96)
    // 往下 5mm 時第一排本來就離上緣夠遠
    expect(edgeShifts(7, 5).top.mm).toBe(0)
  })

  it('安全距離太大時最多移到貼紙格邊，標出被擋住、實際離紙邊多少', () => {
    expect(edgeShifts(9.5, 0).top.capped).toBe(false)
    const { top, bottom } = edgeShifts(10, 0)
    // 第一排最多移到姓名墨跡碰到格子的框（18px），還差一點到 10mm
    expect(top.capped).toBe(true)
    expect(top.px).toBe(18)
    expect(ink.bottom + top.mm).toBeLessThanOrEqual(LABELS.cellHeight - LABELS.cellBorder)
    expect(top.paper).toBeLessThan(10)
    expect(bottom.capped).toBe(true)
    // 上內距 4.6mm 最多用掉 17px（4.498mm）
    expect(bottom.px).toBe(17)
    expect(bottom.mm).toBeLessThanOrEqual(LABELS.cellPaddingTop)
    expect(bottom.paper).toBeCloseTo(bottomGap + bottom.mm, 6)
    const far = edgeShifts(10, -6)
    expect(far.top.capped).toBe(true)
    expect(ink.bottom + far.top.mm).toBeLessThanOrEqual(LABELS.cellHeight - LABELS.cellBorder)
  })

  it('只有第 1 排（頁內第 0、1 張）和第 9 排（第 16、17 張）的上內距變，其他排照舊', () => {
    const s = edgeShifts(7, 0)
    expect(cellPaddingTop(0, s)).toBeCloseTo(LABELS.cellPaddingTop + s.top.mm, 4)
    expect(cellPaddingTop(1, s)).toBe(cellPaddingTop(0, s))
    for (let i = 2; i < 16; i++) expect(cellPaddingTop(i, s)).toBe(LABELS.cellPaddingTop)
    expect(cellPaddingTop(16, s)).toBeCloseTo(LABELS.cellPaddingTop - s.bottom.mm, 4)
    expect(cellPaddingTop(17, s)).toBe(cellPaddingTop(16, s))
    const none = edgeShifts(0, 0)
    expect(cellPaddingTop(0, none)).toBe(LABELS.cellPaddingTop)
    expect(cellPaddingTop(17, none)).toBe(LABELS.cellPaddingTop)
  })
})

describe('邊緣安全距離的輸入', () => {
  it('0–10、最多小數一位，不收負數；後端讀不懂或沒有就用 7', () => {
    expect(parseEdge('7')).toBe(7)
    expect(parseEdge(' 6.5 ')).toBe(6.5)
    expect(parseEdge('0')).toBe(0)
    expect(parseEdge('10')).toBe(10)
    for (const t of ['-1', '10.5', '6.25', 'abc', '', '+7']) expect(parseEdge(t)).toBeNaN()
    expect(edgeFromConfig(undefined)).toBe(EDGE_DEFAULT)
    expect(edgeFromConfig('亂碼')).toBe(7)
    expect(edgeFromConfig('5.5')).toBe(5.5)
  })

  it('上下鍵停在 0 和 10', () => {
    expect(stepOffset(0, -1, 0)).toBe(0)
    expect(stepOffset(0.3, -1, 0)).toBe(0)
    expect(stepOffset(10, 1, 0)).toBe(10)
  })
})
