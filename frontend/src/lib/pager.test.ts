import { describe, expect, it } from 'vitest'
import { jumpTarget, pageItems } from './pager'

const shown = (page: number, pages: number) => pageItems(page, pages).map((p) => (p === 'gap' ? '…' : p + 1)).join(' ')

describe('pageItems', () => {
  it('lists every page when there are only a few', () => {
    expect(shown(0, 1)).toBe('1')
    expect(shown(3, 7)).toBe('1 2 3 4 5 6 7')
  })
  it('keeps the first, the last and the pages around the current one, with gaps between', () => {
    expect(shown(0, 20)).toBe('1 2 3 4 5 … 20')
    expect(shown(9, 20)).toBe('1 … 9 10 11 … 20')
    expect(shown(19, 20)).toBe('1 … 16 17 18 19 20')
    expect(shown(4, 20)).toBe('1 … 4 5 6 … 20')
  })
})

describe('jumpTarget', () => {
  it('turns the typed page into a zero-based page clamped to 1…M', () => {
    expect(jumpTarget('5', 20)).toBe(4)
    expect(jumpTarget(' 1 ', 20)).toBe(0)
    expect(jumpTarget('0', 20)).toBe(0)
    expect(jumpTarget('999', 20)).toBe(19)
    expect(jumpTarget('１２', 20)).toBe(11) // 全形數字
  })
  it('does nothing for blank or non-numbers', () => {
    expect(jumpTarget('', 20)).toBeNull()
    expect(jumpTarget('abc', 20)).toBeNull()
    expect(jumpTarget('-3', 20)).toBeNull()
    expect(jumpTarget('2.5', 20)).toBeNull()
  })
})
