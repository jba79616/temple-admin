import { describe, expect, it } from 'vitest'
import type { LightType, MemberView, RecordView } from '../api/types'
import { cellsFromRecords, undoFill, type Cells } from './cells'
import { renewFromLastYear, renewSize, suggestTaisui } from './renew'

const lt = (id: number, name: string, over: Partial<LightType> = {}): LightType =>
  ({ id, category: 'GENERAL', name, shortName: name.slice(0, 2), price: 300, taisui: false, sortOrder: id, active: true, legacyCode: null, ...over })
const GUANGMING = lt(1, '光明燈')
const WENCHANG = lt(2, '文昌燈')
const TAISUI = lt(3, '太歲燈', { taisui: true })
const CAIKU = lt(11, '補財庫', { category: 'BAGUA', price: 500 })
const BINGFU = lt(18, '制病符', { category: 'BAGUA', price: 500 })
const LEGACY = lt(99, '八卦轉運斗（舊資料）', { category: 'BAGUA', price: 500, active: false, legacyCode: 'bagua' })
const TYPES = [GUANGMING, WENCHANG, TAISUI, CAIKU, BINGFU, LEGACY]

const member = (id: number, taisui: string | null = null) => ({ id, taisui }) as Pick<MemberView, 'id' | 'taisui'>
const rec = (memberId: number, lightTypeId: number): RecordView => ({ memberId, lightTypeId, unitPrice: 300 })

describe('renewFromLastYear (照去年)', () => {
  it('brings last year\'s 光明 and 文昌 of every member in as new this year, without saving anything', () => {
    const plan = renewFromLastYear({}, [member(1), member(2)], TYPES, [rec(1, 1), rec(1, 2), rec(2, 1)])
    expect(plan.added).toEqual(['1:1', '2:1', '1:2'])
    expect(plan.cells).toEqual({ '1:1': 'add', '1:2': 'add', '2:1': 'add' })
    expect(plan.taisui).toEqual([])
    expect(renewSize(plan)).toBe(3)
  })

  it('does not copy last year\'s 太歲燈 but suggests it for whoever offends Tai Sui this year, like 套用建議', () => {
    // 1 號去年安太歲、今年沒犯；2 號去年沒安、今年犯太歲
    const members = [member(1), member(2, '沖太歲')]
    const plan = renewFromLastYear({}, members, TYPES, [rec(1, 3), rec(1, 1), rec(2, 1)])
    expect(plan.cells['1:3']).toBeUndefined()
    expect(plan.taisui).toEqual(['2:3'])
    expect(plan.cells['2:3']).toBe('add')
    expect(plan.taisui).toEqual(suggestTaisui({}, members, TYPES).added)
  })

  it('skips members that are no longer in the household (deleted or moved out)', () => {
    const plan = renewFromLastYear({}, [member(1)], TYPES, [rec(1, 1), rec(5, 1), rec(5, 11)])
    expect(plan.added).toEqual(['1:1'])
    expect(plan.baguaToPick).toEqual([])
  })

  it('never duplicates a lamp already lit this year, nor touches one being added or cancelled now', () => {
    const cells: Cells = { ...cellsFromRecords([rec(1, 1)]), '2:1': 'add', '3:1': 'remove' }
    const plan = renewFromLastYear(cells, [member(1), member(2), member(3)], TYPES, [rec(1, 1), rec(2, 1), rec(3, 1), rec(3, 2)])
    expect(plan.added).toEqual(['3:2'])
    expect(plan.cells).toEqual({ '1:1': 'existing', '2:1': 'add', '3:1': 'remove', '3:2': 'add' })
    // 太歲已經安了也不重複建議
    const lit = renewFromLastYear(cellsFromRecords([rec(4, 3)]), [member(4, '犯太歲')], TYPES, [rec(4, 1)])
    expect(lit.taisui).toEqual([])
  })

  it('cancelling removes exactly what it brought in, keeping cells changed by hand since', () => {
    const before = cellsFromRecords([rec(1, 1)])
    const plan = renewFromLastYear(before, [member(1), member(2, '犯太歲')], TYPES, [rec(1, 1), rec(1, 2), rec(2, 1), rec(2, 2)])
    const edited: Cells = { ...plan.cells }
    delete edited['2:2'] // 櫃台把王二文昌取消
    edited['2:11'] = 'add' // 另外手動加了斗
    expect(undoFill(edited, [...plan.added, ...plan.taisui])).toEqual({ ...before, '2:11': 'add' })
  })

  it('marks legacy 八卦斗 without a type as "to pick" instead of ticking anything', () => {
    const plan = renewFromLastYear({}, [member(1), member(2)], TYPES, [rec(1, 99), rec(2, 1)])
    expect(plan.baguaToPick).toEqual([1])
    expect(Object.keys(plan.cells).filter((k) => k.startsWith('1:'))).toEqual([])
    expect(renewSize(plan)).toBe(2)
  })

  it('carries 八卦斗 types over once last year has them (117 年起), but not for someone who already has 斗 this year', () => {
    const plan = renewFromLastYear({ '2:18': 'existing' }, [member(1), member(2)], TYPES, [rec(1, 11), rec(1, 18), rec(2, 11), rec(2, 99)])
    expect(plan.added).toEqual(['1:11', '1:18'])
    expect(plan.cells['2:11']).toBeUndefined()
    expect(plan.baguaToPick).toEqual([])
    // 同一人去年既有舊資料斗又有斗型：帶了斗型就不再提醒選
    expect(renewFromLastYear({}, [member(3)], TYPES, [rec(3, 99), rec(3, 11)]).baguaToPick).toEqual([])
  })

  it('skips lamps that are no longer offered', () => {
    const types = [GUANGMING, { ...WENCHANG, active: false }, TAISUI]
    expect(renewFromLastYear({}, [member(1)], types, [rec(1, 1), rec(1, 2)]).added).toEqual(['1:1'])
  })

  it('has nothing to bring when last year is empty', () => {
    const plan = renewFromLastYear({}, [member(1)], TYPES, [])
    expect(renewSize(plan)).toBe(0)
    expect(plan.cells).toEqual({})
  })
})
