import { describe, expect, it } from 'vitest'
import { batchCountText, batchPrintPath, chantRangeText, filterReady, parseHouseholds } from './reprint'

const today = new Date('2026-12-19T10:00:00+08:00')

describe('batchPrintPath', () => {
  it('reuses the existing print pages with the batch id', () => {
    expect(batchPrintPath({ id: 3, kind: 'CARD' })).toBe('/print/cards?batch=3')
    expect(batchPrintPath({ id: 3, kind: 'BAGUA_CARD' })).toBe('/print/bagua-cards?batch=3')
    expect(batchPrintPath({ id: 3, kind: 'CHANT' })).toBe('/print/chant-list?batch=3')
  })

  it('pins the wenshu dates and the name list ceremony year in the URL, like the print home page', () => {
    const wenshu = new URLSearchParams(batchPrintPath({ id: 4, kind: 'WENSHU' }, '十二', today).split('?')[1])
    expect(wenshu.get('batch')).toBe('4')
    expect(wenshu.get('ritualYear')).toBe('丙午')
    expect(wenshu.get('petitionYear')).toBe('丙午')
    expect(wenshu.get('petitionMonth')).toBe('十二')
    const names = new URLSearchParams(batchPrintPath({ id: 5, kind: 'NAME_LIST' }, '十二', today).split('?')[1])
    expect(names.get('batch')).toBe('5')
    expect(names.get('petitionYear')).toBe('丙午')
  })
})

describe('parseHouseholds', () => {
  it('reads numbers separated by commas, spaces or 、', () => {
    expect(parseHouseholds('12, 15 20、7')).toEqual([12, 15, 20, 7])
    expect(parseHouseholds('  ')).toBeNull()
    expect(parseHouseholds('12, a')).toBeNull()
    expect(parseHouseholds('0')).toBeNull()
  })
})

describe('filterReady', () => {
  it('needs both dates in order, or at least one household', () => {
    expect(filterReady({ mode: 'UNPRINTED' })).toBe(true)
    expect(filterReady({ mode: 'REGISTERED', from: '2026-01-01', to: '2026-01-31' })).toBe(true)
    expect(filterReady({ mode: 'REGISTERED', from: '2026-02-01', to: '2026-01-31' })).toBe(false)
    expect(filterReady({ mode: 'REGISTERED', from: '2026-02-01' })).toBe(false)
    expect(filterReady({ mode: 'HOUSEHOLD', households: [] })).toBe(false)
    expect(filterReady({ mode: 'HOUSEHOLD', households: [3] })).toBe(true)
  })
})

describe('texts', () => {
  it('describes the chant numbers and how many in a batch are new', () => {
    expect(chantRangeText({ chantFrom: 1433, chantTo: 1440 })).toBe('第 1433～1440 號')
    expect(chantRangeText({ chantFrom: 9, chantTo: 9 })).toBe('第 9 號')
    expect(chantRangeText({ chantFrom: null, chantTo: null })).toBe('')
    expect(batchCountText({ count: 12, newCount: 12, unit: '張', status: 'PRINTED' })).toBe('12 張')
    expect(batchCountText({ count: 12, newCount: 0, unit: '張', status: 'PRINTED' })).toBe('12 張（都是重印）')
    expect(batchCountText({ count: 12, newCount: 10, unit: '人', status: 'PENDING' })).toBe('12 人（還沒印過 10）')
  })
})
