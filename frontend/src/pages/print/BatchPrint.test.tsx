// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BaguaCards, Cards, Wenshu } from '../../api/types'
import BaguaCardsPrint from './BaguaCardsPrint'
import CardsPrint from './CardsPrint'
import WenshuPrint from './WenshuPrint'

const api = vi.hoisted(() => ({ cardsByBatch: vi.fn(), baguaCardsByBatch: vi.fn(), wenshuByBatch: vi.fn(), cardsByYear: vi.fn(), baguaCards: vi.fn(), wenshu: vi.fn() }))
vi.mock('../../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../api')>()), print: api }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.resetAllMocks()
})

async function renderAt(url: string) {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[url]}><Routes>
      <Route path="/print/cards" element={<CardsPrint />} />
      <Route path="/print/bagua-cards" element={<BaguaCardsPrint />} />
      <Route path="/print/wenshu" element={<WenshuPrint />} />
    </Routes></MemoryRouter>)
  })
}

const toolbar = () => container.querySelector('[data-print-toolbar]')?.textContent ?? ''

describe('補印的一批用原本的列印頁', () => {
  it('安燈卡：照這批印，標記改到補印頁按，不另外放「已印好」', async () => {
    const cards: Cards = { templeName: '無極聖殿', year: 2027, rocYear: 116, lightTypeName: null, householdNumber: null, excludedCount: 1,
      cards: [{ recordId: 1, orderItemId: 2, shortName: '光明', detail: null, name: '王補印', cityDistrict: '雲林縣元長鄉', address: '好收路1號' }] }
    api.cardsByBatch.mockResolvedValue(cards)
    await renderAt('/print/cards?batch=4')
    expect(api.cardsByBatch).toHaveBeenCalledWith(4)
    expect(api.cardsByYear).not.toHaveBeenCalled()
    expect(toolbar()).toContain('補印第 4 批 · 民國 116 年 · 1 張 · 1 頁')
    expect(toolbar()).toContain('印好後回補印頁按「印好了」')
    expect(toolbar()).not.toContain('已印好')
    expect(container.querySelector('[data-print-notice]')?.textContent).toBe('這批另有 1 張沒有印：產生這批之後燈被取消或成員已刪除。')
    expect(container.textContent).toContain('王補印')
  })

  it('八卦小卡', async () => {
    const cards: BaguaCards = { templeName: '無極聖殿', year: 2027, rocYear: 116, householdNumber: null, excludedCount: 0,
      cards: [{ recordId: 1, householdNumber: 3, typeName: '制劍鋒', name: '陳補印', gender: 'F', ganzhi: null, leap: false, month: null, day: null, hour: null, cityDistrict: '', street: '' }] }
    api.baguaCardsByBatch.mockResolvedValue(cards)
    await renderAt('/print/bagua-cards?batch=5')
    expect(api.baguaCardsByBatch).toHaveBeenCalledWith(5)
    expect(api.baguaCards).not.toHaveBeenCalled()
    expect(toolbar()).toContain('補印第 5 批 · 民國 116 年 · 1 張')
  })

  it('制星補運文疏', async () => {
    const wenshu: Wenshu = { templeName: '無極聖殿', templeAddress: '', householdNumber: null, year: 2027, ganzhiYear: '丁未', prayerMonth: '十二',
      sheets: [{ recordId: 8, memberId: 2, householdNumber: 3, baguaName: '制劍鋒', name: '陳補印', gender: 'F', ganzhi: '甲子', leap: false,
        month: 1, day: 1, hour: '子', cityDistrict: '雲林縣元長鄉', address: '好收路1號' }] }
    api.wenshuByBatch.mockResolvedValue(wenshu)
    await renderAt('/print/wenshu?batch=6&ritualYear=丙午&ritualMonth=十一&ritualDay=初一')
    expect(api.wenshuByBatch).toHaveBeenCalledWith(6)
    expect(api.wenshu).not.toHaveBeenCalled()
    expect(toolbar()).toContain('補印第 6 批 · 1 張')
    expect(container.querySelector('.wenshu-sheet')?.getAttribute('data-label')).toBe('第 3 戶陳補印（制劍鋒）')
  })
})
