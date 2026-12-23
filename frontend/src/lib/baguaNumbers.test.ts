import { describe, expect, it } from 'vitest'
import type { LightType } from '../api/types'
import { baguaNo, parseBaguaNumbers, rejectedMessage, rejectedText } from './baguaNumbers'

const lt = (id: number, name: string, legacyCode: string | null, active = true): LightType =>
  ({ id, category: 'BAGUA', name, shortName: name, price: 100, taisui: false, sortOrder: id, active, legacyCode })
const BAGUA = [lt(6, '補財庫', '01'), lt(9, '制劍鋒', '06'), lt(15, '制五鬼官符', '12'), lt(20, '制空亡', '19', false), lt(27, '八卦轉運斗（舊資料）', 'bagua')]
const parse = (text: string) => parseBaguaNumbers(text, BAGUA, () => 'none')
const ids = (text: string) => parse(text).types.map((t) => t.id)

describe('parseBaguaNumbers', () => {
  it.each(['6 12', '06 12', '6　12', '6,12', '6，12', '6、12', '０６、１２', ' 6, 12、', '6 06 12 12'])('reads %s', (text) => {
    expect(ids(text)).toEqual([9, 15])
    expect(rejectedMessage(parse(text))).toBe('')
  })

  it('lists what it cannot use and still reads the rest', () => {
    const r = parse('6 99 abc 0 612 19 1 bagua ９９')
    expect(r.types.map((t) => t.id)).toEqual([9, 6])
    expect(rejectedMessage(r)).toBe('沒有這個編號：99、abc、0、612、bagua；已停用，不能新安：19 制空亡')
    expect(rejectedText(r)).toBe('99 abc 0 612 bagua 19')
  })

  it('accepts a retired type the member already has', () => {
    expect(parseBaguaNumbers('19', BAGUA, () => 'remove').types.map((t) => t.id)).toEqual([20])
  })

  it('is empty for an empty box', () => { expect(parse(' 、 ')).toEqual({ types: [], unknown: [], inactive: [] }) })
})

it('shows two-digit numbers, and nothing for the legacy type', () => {
  expect(BAGUA.map(baguaNo)).toEqual(['01', '06', '12', '19', ''])
})
