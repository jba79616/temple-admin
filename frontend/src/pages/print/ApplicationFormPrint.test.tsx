import { describe, expect, it } from 'vitest'
import type { ApplicationForm, FormBlock, FormHousehold, FormPerson, FormScope } from '../../api/types'
import { paginate } from './ApplicationFormPrint'

function people(prefix: string, n: number): FormPerson[] {
  return Array.from({ length: n }, (_, i) => ({ name: `${prefix}${i + 1}`, gender: 'M', ganzhi: null, leap: false, month: null, day: null, hour: null }))
}

function form(scope: FormScope, households: FormHousehold[]): ApplicationForm {
  return { templeName: '無極聖殿', year: 2026, rocYear: 115, scope, title: '參加安斗申報單', baguaTypes: [], households }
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
})
