// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BaguaCard, BaguaCards } from '../../api/types'
import { hasBaguaCardsToPrint } from '../../lib/orders'
import BaguaCardsPrint, { cardLayout, targetOf } from './BaguaCardsPrint'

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
        <Routes><Route path="/print/bagua-cards" element={<BaguaCardsPrint />} /></Routes>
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
    expect(document.title).toBe('八卦小卡 第 636 戶 民國116年')
  })

  it('prints the name, birth and the address it was given (the household address when the member has none)', async () => {
    baguaCards.mockResolvedValue(data([card(1, '陳俊文', '補財庫', { leap: true, month: 12, day: 29 })]))
    await renderAt('/print/bagua-cards?householdId=1439&year=2027')
    const text = container.querySelector('[data-bagua-card]')!.textContent
    expect(text).toContain('辛酉年閏12月29日辰時生')
    expect(text).toContain('嘉義縣新港鄉')
    expect(text).toContain('福德村福德路140巷57號')
  })

  it('prints only the horizontal card: Arabic house numbers, no 直書／橫書 switch in the toolbar', async () => {
    baguaCards.mockResolvedValue(data([card(1, '陳俊文', '補財庫')]))
    // 舊網址帶 style=vertical 也一樣印橫書
    await renderAt('/print/bagua-cards?householdId=1439&year=2027&style=vertical')
    const labels = Array.from(container.querySelectorAll('button')).map((b) => b.textContent)
    expect(labels).not.toContain('直書')
    expect(labels).not.toContain('橫書')
    expect(container.querySelector('[data-address]')!.textContent).toBe('嘉義縣新港鄉福德村福德路140巷57號')
    expect(container.querySelector('[class*="writing-mode"]')).toBeNull()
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

  it('shrinks the longest name onto one line and keeps the longest address to two lines at full size', () => {
    const l = cardLayout(longest)
    expect(l.name.lines).toEqual(['潮震瑞好股份有限公司'])
    expect(l.name.pt).toBeLessThan(22)
    expect(l.address).toMatchObject({ pt: 10 })
    expect(l.address.lines).toHaveLength(2)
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
