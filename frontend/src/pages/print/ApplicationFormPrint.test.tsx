import { describe, expect, it } from 'vitest'
import type { ApplicationForm, FormBlock, FormHousehold, FormPerson, FormScope } from '../../api/types'
import { formHeading, formSnapshots, NAME_MIN_PT, nameLayout, paginate, rowHeight, sheetRows } from './ApplicationFormPrint'
import { qrText } from './scanForm'

function people(prefix: string, n: number): FormPerson[] {
  return Array.from({ length: n }, (_, i) => ({ name: `${prefix}${i + 1}`, gender: 'M', ganzhi: null, leap: false, month: null, day: null, hour: null }))
}

function form(scope: FormScope, households: FormHousehold[]): ApplicationForm {
  return { templeName: '無極聖殿', templeRegion: '雲林縣元長鄉', year: 2026, rocYear: 115, scope, title: '參加安斗申報單', baguaTypes: [], households }
}

const shape = (blocks: FormBlock[]) => blocks.map((b) => [b.address, b.people.length])

describe('paginate', () => {
  it('keeps 24 rows of one address block on a page, like before', () => {
    const sheets = paginate(form('LIT', [{ householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: people('a', 25) }] }]))
    expect(sheets.map((s) => shape(s.blocks))).toEqual([[['A', 24]], [['A', 1]]])
  })

  it('puts several address blocks on one page and starts every household on a new page', () => {
    const sheets = paginate(form('LIT', [
      { householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: people('a', 4) }, { address: 'B', people: people('b', 3) }] },
      { householdNumber: 2, headName: '乙', blocks: [{ address: 'C', people: people('c', 2) }] },
    ]))
    expect(sheets.map((s) => [s.household.householdNumber, shape(s.blocks)])).toEqual([
      [1, [['A', 4], ['B', 3]]],
      [2, [['C', 2]]],
    ])
  })

  it('moves to the next page by height and repeats the address of a block that is split', () => {
    // 每多一個住址區塊佔掉約 1.8 列的高度：A 20 列後，B 只放得下 2 列，剩下的接到下一頁並重印 B 的住址
    const sheets = paginate(form('LIT', [
      { householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: people('a', 20) }, { address: 'B', people: people('b', 5) }] },
    ]))
    expect(sheets.map((s) => shape(s.blocks))).toEqual([[['A', 20], ['B', 2]], [['B', 3]]])
  })

  it('does not leave an address heading at the bottom of a page without a row under it', () => {
    const sheets = paginate(form('LIT', [
      { householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: people('a', 23) }, { address: 'B', people: people('b', 1) }] },
    ]))
    expect(sheets.map((s) => shape(s.blocks))).toEqual([[['A', 23]], [['B', 1]]])
  })

  it('keeps 23 rows per page on the bagua form', () => {
    const sheets = paginate(form('BAGUA', [{ householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: people('a', 24) }] }]))
    expect(sheets.map((s) => shape(s.blocks))).toEqual([[['A', 23]], [['A', 1]]])
  })

  it('lays out several address blocks per household on the bagua form too', () => {
    // 八卦斗印全戶、依住址分區塊：A 19 列後 B 只放得下 2 列，剩下的接到下一頁並重印 B 的住址
    const sheets = paginate(form('BAGUA', [
      { householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: people('a', 19) }, { address: 'B', people: people('b', 5) }] },
      { householdNumber: 2, headName: '乙', blocks: [{ address: 'C', people: people('c', 1) }] },
    ]))
    expect(sheets.map((s) => [s.household.householdNumber, shape(s.blocks)])).toEqual([
      [1, [['A', 19], ['B', 2]]],
      [1, [['B', 3]]],
      [2, [['C', 1]]],
    ])
  })

  it('counts the taller row of a wrapped name when it decides where a page ends', () => {
    // 23 列一般高度後還剩 9.5mm 多一點：一般名字放得下，換行的名字（11.2mm）要換頁
    const fits = paginate(form('LIT', [{ householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: people('a', 24) }] }]))
    expect(fits.map((s) => shape(s.blocks))).toEqual([[['A', 24]]])
    const long = [...people('a', 23), { ...people('x', 1)[0], name: '潮震瑞好股份有限公司' }]
    const sheets = paginate(form('LIT', [{ householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: long }] }]))
    expect(sheets.map((s) => shape(s.blocks))).toEqual([[['A', 23]], [['A', 1]]])
    expect(sheets[1].blocks[0].people[0].name).toBe('潮震瑞好股份有限公司')
  })

  it('does the same on the bagua form', () => {
    const long = [...people('a', 22), { ...people('x', 1)[0], name: '潮震瑞好股份有限公司' }]
    const sheets = paginate(form('BAGUA', [{ householdNumber: 1, headName: '甲', blocks: [{ address: 'A', people: long }] }]))
    expect(sheets.map((s) => shape(s.blocks))).toEqual([[['A', 22]], [['A', 1]]])
  })
})

describe('nameLayout', () => {
  it('keeps names of up to four characters at full size', () => {
    expect(nameLayout('吳陳億玲')).toEqual({ pt: 20, lines: ['吳陳億玲'] })
    expect(nameLayout('張\u3000妙')).toEqual({ pt: 20, lines: ['張\u3000妙'] })
  })

  it('shrinks a name that does not fit, but not below the minimum', () => {
    const five = nameLayout('阮氏竺玲美')
    expect(five.lines).toEqual(['阮氏竺玲美'])
    expect(five.pt).toBe(16)
    const six = nameLayout('歐陽阮氏竺玲')
    expect(six.lines).toHaveLength(1)
    expect(six.pt).toBeGreaterThanOrEqual(NAME_MIN_PT)
    expect(six.pt).toBeLessThan(16)
  })

  it('wraps a name that is still too long at the minimum size into even lines', () => {
    expect(nameLayout('潮震瑞好股份有限公司')).toEqual({ pt: NAME_MIN_PT, lines: ['潮震瑞好股', '份有限公司'] })
    expect(nameLayout('財團法人雲林縣無極聖殿管理委員會').lines).toEqual(['財團法人雲林', '縣無極聖殿管', '理委員會'])
  })

  it('counts half-width letters as half a character', () => {
    expect(nameLayout('ABCDEFGH')).toEqual({ pt: 20, lines: ['ABCDEFGH'] })
  })
})

describe('rowHeight', () => {
  it('grows only for wrapped names', () => {
    const p = people('a', 1)[0]
    expect(rowHeight('general', p)).toBe(9.5)
    expect(rowHeight('bagua', p)).toBe(8.6)
    expect(rowHeight('bagua', { ...p, name: '阮氏竺玲美' })).toBe(8.6)
    expect(rowHeight('general', { ...p, name: '潮震瑞好股份有限公司' })).toBeCloseTo(11.2)
    expect(rowHeight('bagua', { ...p, name: '潮震瑞好股份有限公司' })).toBeCloseTo(11.2)
  })
})

describe('formHeading', () => {
  it('puts the region before the temple name like the old reports', () => {
    expect(formHeading({ ...form('BAGUA', []), title: '八卦轉運斗' })).toBe('雲林縣元長鄉 無極聖殿八卦轉運斗')
    expect(formHeading(form('LIT', []))).toBe('雲林縣元長鄉 無極聖殿參加安斗申報單')
    expect(formHeading({ ...form('LIT', []), templeRegion: '' })).toBe('無極聖殿參加安斗申報單')
  })
})

describe('scannable form', () => {
  const withIds = (n: number, base = 100) => people('p', n).map((p, i) => ({ ...p, memberId: base + i }))
  const hh = (num: number, blocks: FormBlock[]): FormHousehold => ({ householdNumber: num, headName: '甲', blocks, householdId: num * 10 })

  it('keeps the old layout exactly when not scannable', () => {
    const data = form('LIT', [hh(1, [{ address: 'A', people: withIds(25) }])])
    expect(paginate(data).map((s) => [shape(s.blocks), s.newRows, s.page])).toEqual([[[['A', 24]], undefined, undefined], [[['A', 1]], undefined, undefined]])
  })

  it('fits one row less per page and ends every household with three blank rows for new members', () => {
    const sheets = paginate(form('LIT', [hh(1, [{ address: 'A', people: withIds(5) }]), hh(2, [{ address: 'B', people: withIds(23) }])]), true)
    expect(sheets.map((s) => [s.household.householdNumber, shape(s.blocks), s.newRows ?? 0, s.page, s.pages])).toEqual([
      [1, [['A', 5]], 3, 1, 1],
      // 23 列剛好滿一頁，空白列換到下一頁（那一頁只有新成員）
      [2, [['B', 23]], 0, 1, 2],
      [2, [], 3, 2, 2],
    ])
  })

  it('uses two blank rows when three no longer fit on the last page', () => {
    // 一頁可用 23 × 9.5mm；20 列後剩 28.5mm：放不下 7 + 3 × 9.5 = 35.5，放得下 7 + 2 × 9.5 = 26
    const sheets = paginate(form('LIT', [hh(1, [{ address: 'A', people: withIds(20) }])]), true)
    expect(sheets.map((s) => [shape(s.blocks), s.newRows])).toEqual([[[['A', 20]], 2]])
  })

  it('records every box on paper in mm and which member or blank row it belongs to', () => {
    const sheets = paginate(form('LIT', [hh(1, [{ address: 'A', people: withIds(2) }])]), true)
    const rows = sheetRows(sheets[0], [1, 2, 3])
    expect(rows.map((r) => [r.memberId, r.newSlot])).toEqual([[100, null], [101, null], [null, 1], [null, 2], [null, 3]])
    // 第一列第一個框：申報單座標 (0.9, 8.5 + 10.8 + 7.9 + 16.8 + 0.3) → 紙上 5 + x × 0.98425、6.35 + y × 0.98425
    expect(rows[0].boxes[0]).toEqual({ lightTypeId: 1, rect: { x: 5.89, y: 49.95, w: 7.97, h: 7.68 } })
    expect(rows[0].boxes.map((b) => b.lightTypeId)).toEqual([1, 2, 3])
    expect(rows[1].boxes[0].rect.y - rows[0].boxes[0].rect.y).toBeCloseTo(9.35, 1)
    expect(rows[2].write).toHaveLength(6)
    expect(rows[2].area?.x).toBe(5)
    expect(formSnapshots(sheets, [1, 2, 3])).toEqual([{ householdId: 10, pages: [{ page: 1, rows }] }])
  })

  it('puts the household, page and snapshot version in the QR, without names', () => {
    expect(qrText(2027, 1234, 1, 2, 3)).toBe('TA1|Y=2027|H=1234|P=1/2|V=3')
  })
})
