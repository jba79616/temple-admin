// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BaguaCard, BaguaCards } from '../../api/types'
import { hasBaguaCardsToPrint } from '../../lib/orders'
import BaguaCardsPrint, { horizontalLayout, targetOf, verticalLayout } from './BaguaCardsPrint'

const { baguaCards } = vi.hoisted(() => ({ baguaCards: vi.fn() }))
vi.mock('../../api', async (importOriginal) => ({ ...(await importOriginal<object>()), print: { baguaCards } }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const card = (recordId: number, name: string, typeName: string, extra: Partial<BaguaCard> = {}): BaguaCard => ({
  recordId, householdNumber: 636, typeName, name, ganzhi: '辛酉', leap: false, month: 3, day: 1, hour: '辰',
  cityDistrict: '嘉義縣新港鄉', street: '福德村福德路140巷57號', ...extra,
})

const data = (cards: BaguaCard[], extra: Partial<BaguaCards> = {}): BaguaCards => ({
  templeName: '無極聖殿', year: 2027, rocYear: 116, householdNumber: 636, cards, excludedCount: 0, ...extra,
})

let container: HTMLDivElement
let root: Root
let search = ''

function Search() {
  search = useLocation().search
  return null
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  baguaCards.mockReset()
})

async function renderAt(url: string) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/print/bagua-cards" element={<><BaguaCardsPrint /><Search /></>} /></Routes>
      </MemoryRouter>,
    )
  })
}

const cardsOn = (sheet: Element) => sheet.querySelectorAll('[data-bagua-card]')

describe('BaguaCardsPrint', () => {
  it('prints one card for every bagua a member has, 18 to an A4 sheet', async () => {
    const cards = [card(1, '陳俊文', '補財庫'), card(2, '陳俊文', '制太陰'),
      ...Array.from({ length: 17 }, (_, i) => card(10 + i, `林${i}`, '制天狗'))]
    baguaCards.mockResolvedValue(data(cards))
    await renderAt('/print/bagua-cards?householdId=1439&year=2027')

    expect(baguaCards).toHaveBeenCalledWith({ householdId: 1439, year: 2027 })
    const sheets = container.querySelectorAll('[data-bagua-sheet]')
    expect(sheets).toHaveLength(2)
    expect(cardsOn(sheets[0])).toHaveLength(18)
    expect(cardsOn(sheets[1])).toHaveLength(1)
    const first = cardsOn(sheets[0])[0].textContent
    expect(first).toContain('補財庫')
    expect(first).toContain('陳俊文')
    expect(cardsOn(sheets[0])[1].textContent).toContain('制太陰')
    expect(container.textContent).toContain('第 636 戶 · 民國 116 年 · 19 張 · 2 頁')
    expect(document.title).toBe('八卦小卡 直書 第 636 戶 民國116年')
  })

  it('prints the name, birth and the address it was given (the household address when the member has none)', async () => {
    baguaCards.mockResolvedValue(data([card(1, '陳俊文', '補財庫', { leap: true, month: 12, day: 29 })]))
    await renderAt('/print/bagua-cards?householdId=1439&year=2027&style=horizontal')
    const text = container.querySelector('[data-bagua-card]')!.textContent
    expect(text).toContain('辛酉年閏12月29日辰時生')
    expect(text).toContain('嘉義縣新港鄉')
    expect(text).toContain('福德村福德路140巷57號')
  })

  it('switches between 直書 and 橫書 in the URL, so 下載 PDF gets the version on screen', async () => {
    baguaCards.mockResolvedValue(data([card(1, '陳俊文', '補財庫')]))
    await renderAt('/print/bagua-cards?householdId=1439&year=2027')
    const button = (label: string) => Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label)!
    expect(button('直書').getAttribute('aria-pressed')).toBe('true')
    // 直書：門牌數字換成國字
    expect(container.querySelector('[data-address]')!.textContent).toContain('一四〇巷五七號')

    await act(async () => button('橫書').click())
    expect(new URLSearchParams(search).get('style')).toBe('horizontal')
    expect(new URLSearchParams(search).get('householdId')).toBe('1439')
    expect(button('橫書').getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('[data-address]')!.textContent).toContain('140巷57號')
    expect(document.title).toBe('八卦小卡 橫書 第 636 戶 民國116年')
    expect(baguaCards).toHaveBeenCalledTimes(1)
  })

  it('says how many bagua of an order were left out', async () => {
    baguaCards.mockResolvedValue(data([card(1, '陳俊文', '補財庫')], { excludedCount: 2 }))
    await renderAt('/print/bagua-cards?orderId=4025')
    expect(baguaCards).toHaveBeenCalledWith({ orderId: 4025 })
    expect(container.textContent).toContain('本單另有 2 項八卦斗未列入')
  })

  it('says so when there is nothing to print', async () => {
    baguaCards.mockResolvedValue(data([], { householdNumber: null }))
    await renderAt('/print/bagua-cards?year=2027')
    expect(baguaCards).toHaveBeenCalledWith({ year: 2027 })
    expect(container.textContent).toContain('沒有可印的八卦小卡')
  })
})

describe('長名字、長地址', () => {
  const longest = card(1, '潮震瑞好股份有限公司', '剪刀板鐵掃帚', { cityDistrict: '臺北市中正區', street: '永功里14鄰泉州街20巷25弄24號5樓' })

  it('橫書 shrinks the longest name onto one line and keeps the longest address to two lines at full size', () => {
    const l = horizontalLayout(longest)
    expect(l.name.lines).toEqual(['潮震瑞好股份有限公司'])
    expect(l.name.pt).toBeLessThan(22)
    expect(l.address).toMatchObject({ pt: 10 })
    expect(l.address.lines).toHaveLength(2)
  })

  it('直書 shrinks first, then breaks the longest name into two even columns, and fits the address in three', () => {
    const l = verticalLayout(longest)
    expect(l.name).toEqual({ pt: 13, lines: ['潮震瑞好股', '份有限公司'] })
    expect(l.address.lines.length).toBeLessThanOrEqual(3)
    expect(l.address.lines.join('')).toBe('臺北市中正區永功里一四鄰泉州街二〇巷二五弄二四號五樓')
    expect(l.birth.pt).toBe(10)
    expect(verticalLayout({ ...longest, leap: true, month: 12, day: 29 }).birth.pt).toBe(9)
  })
})

describe('helpers', () => {
  it('reads the range from the URL like the lamp cards', () => {
    expect(targetOf('7', null, '2026')).toEqual({ orderId: 7 })
    expect(targetOf(null, '1439', '2026')).toEqual({ householdId: 1439, year: 2026 })
    expect(targetOf(null, null, null)).toEqual({ year: undefined })
  })

  it('offers 列印本單八卦小卡 only for an active, non-import order that added a bagua', () => {
    const item = (lightCategory: 'GENERAL' | 'BAGUA', action: 'ADD' | 'REMOVE' = 'ADD') => ({ action, reversal: false, lightCategory }) as never
    expect(hasBaguaCardsToPrint({ kind: 'COUNTER', status: 'ACTIVE', items: [item('GENERAL'), item('BAGUA')] })).toBe(true)
    expect(hasBaguaCardsToPrint({ kind: 'COUNTER', status: 'ACTIVE', items: [item('GENERAL'), item('BAGUA', 'REMOVE')] })).toBe(false)
    expect(hasBaguaCardsToPrint({ kind: 'IMPORT', status: 'ACTIVE', items: [item('BAGUA')] })).toBe(false)
    expect(hasBaguaCardsToPrint({ kind: 'COUNTER', status: 'VOIDED', items: [item('BAGUA')] })).toBe(false)
  })
})
