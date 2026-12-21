import { describe, expect, it } from 'vitest'
import { cellText, encodeIds, labelPosition, loadMarks, marksKey, paginate, parseIds, parseStart, positionText, reprintPath, reprintSlots, saveMarks } from './labelReprint'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
}

describe('labelPosition', () => {
  it('從 0 算的第幾張換成第幾頁、第幾排、左右', () => {
    expect(labelPosition(0)).toEqual({ page: 1, row: 1, side: 'left', cell: 1 })
    expect(labelPosition(1)).toEqual({ page: 1, row: 1, side: 'right', cell: 2 })
    expect(labelPosition(17)).toEqual({ page: 1, row: 9, side: 'right', cell: 18 })
    expect(labelPosition(18)).toEqual({ page: 2, row: 1, side: 'left', cell: 1 })
    expect(labelPosition(52)).toEqual({ page: 3, row: 9, side: 'left', cell: 17 })
  })

  it('寫成紙上數的樣子', () => {
    expect(positionText(labelPosition(37))).toBe('第 3 頁 第 1 排 右')
    expect(cellText(5)).toBe('第 3 排 左')
    expect(cellText(18)).toBe('第 9 排 右')
  })
})

describe('網址參數', () => {
  it('id 用點隔開，讀回來去重、去掉不合格的', () => {
    expect(encodeIds([12, 3, 456])).toBe('12.3.456')
    expect(parseIds('12.3.456')).toEqual([12, 3, 456])
    expect(parseIds('5.x.5.-1.0.7.')).toEqual([5, 7])
    expect(parseIds(null)).toEqual([])
  })

  it('起始格 1–18，其他都當 1', () => {
    expect(parseStart('5')).toBe(5)
    expect(parseStart('18')).toBe(18)
    for (const bad of [null, '', '0', '19', '2.5', 'abc']) expect(parseStart(bad)).toBe(1)
  })

  it('只印標記的網址；從第 1 格開始就不帶 start', () => {
    expect(reprintPath([3, 1], 5)).toBe('/print/labels?only=3.1&start=5')
    expect(reprintPath([3], 1)).toBe('/print/labels?only=3')
    // PdfService 只收 [\w&=%.-]
    expect(/^[\w&=%.-]*$/.test(reprintPath([1, 22, 333], 18).split('?')[1])).toBe(true)
  })
})

describe('reprintSlots', () => {
  const rows = [10, 20, 30, 40, 50].map((id) => ({ id }))

  it('依整份的順序排（不是標記的先後），前面空 start−1 格', () => {
    const { slots, missing } = reprintSlots(rows, [40, 10, 30], 5)
    expect(slots.map((s) => s?.id ?? null)).toEqual([null, null, null, null, 10, 30, 40])
    expect(missing).toEqual([])
  })

  it('名單裡已經沒有的標記不印，另外回報', () => {
    const { slots, missing } = reprintSlots(rows, [99, 20], 1)
    expect(slots.map((s) => s?.id)).toEqual([20])
    expect(missing).toEqual([99])
  })

  it('從第 18 格開始，第 2 張起排到下一頁', () => {
    const pages = paginate(reprintSlots(rows, [10, 20], 18).slots)
    expect(pages).toHaveLength(2)
    expect(pages[0][17]?.id).toBe(10)
    expect(pages[1][0]?.id).toBe(20)
  })
})

describe('localStorage 的標記', () => {
  it('每個年度分開存，空的就刪掉', () => {
    const s = memoryStorage()
    saveMarks(2027, [5, 3], s)
    saveMarks(2026, [9], s)
    expect(loadMarks(2027, s)).toEqual([5, 3])
    expect(loadMarks(2026, s)).toEqual([9])
    expect(loadMarks(2025, s)).toEqual([])
    saveMarks(2027, [], s)
    expect(s.data.has(marksKey(2027))).toBe(false)
  })

  it('內容讀不懂就當沒有標記', () => {
    const s = memoryStorage()
    s.setItem(marksKey(2027), '{oops')
    expect(loadMarks(2027, s)).toEqual([])
    s.setItem(marksKey(2027), '{"a":1}')
    expect(loadMarks(2027, s)).toEqual([])
    s.setItem(marksKey(2027), '[4,"x",4,8]')
    expect(loadMarks(2027, s)).toEqual([4, 8])
  })
})
