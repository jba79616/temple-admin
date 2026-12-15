// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Wenshu, WenshuSheet } from '../../api/types'
import WenshuPrint from './WenshuPrint'

const { wenshu } = vi.hoisted(() => ({ wenshu: vi.fn() }))
vi.mock('../../api', () => ({ print: { wenshu } }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const person = (recordId: number, householdNumber: number, name: string, baguaName: string | null = '補財庫'): WenshuSheet => ({
  recordId, memberId: recordId, householdNumber, baguaName, name, gender: 'M', ganzhi: '壬辰', leap: false, month: 1, day: 1, hour: '子',
  cityDistrict: '臺北市大安區', address: '復興南路1號',
})
const batch: Wenshu = {
  templeName: '無極聖殿', templeAddress: '', householdNumber: null, year: 2026, ganzhiYear: '丙午', prayerMonth: '十',
  sheets: [person(1, 3, '林戶長', '制劍鋒'), { ...person(2, 3, '林女兒', '補財庫'), memberId: 9 }, { ...person(3, 3, '林女兒', '制太陰'), memberId: 9 },
    person(4, 8, '郭安斗', null)],
}

let container: HTMLDivElement
let root: Root
let search = ''

function Search() {
  search = useLocation().search
  return null
}

beforeEach(() => {
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  wenshu.mockReset()
  vi.restoreAllMocks()
})

async function renderAt(url: string) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/print/wenshu" element={<><WenshuPrint /><Search /></>} /></Routes>
      </MemoryRouter>,
    )
  })
}

describe('WenshuPrint', () => {
  it('prints one sheet per bagua lamp of the chosen batch, with the lamp name in red', async () => {
    wenshu.mockResolvedValue(batch)
    await renderAt('/print/wenshu?scope=BAGUA&year=2027&from=1&to=215')

    expect(wenshu).toHaveBeenCalledExactlyOnceWith({ scope: 'BAGUA', year: 2027, from: 1, to: 215 })
    expect(container.querySelector('[data-print-toolbar]')?.textContent).toContain('民國 116 年安斗的戶 第 1–215 戶 · 4 張')
    const sheets = [...container.querySelectorAll<HTMLElement>('.wenshu-sheet')]
    expect(sheets.map((s) => s.dataset.label)).toEqual(['第 3 戶林戶長（制劍鋒）', '第 3 戶林女兒（補財庫）', '第 3 戶林女兒（制太陰）', '第 8 戶郭安斗'])
    expect(sheets.map((s) => s.querySelector('[data-bagua]')?.textContent)).toEqual(['制劍鋒', '補財庫', '制太陰', ''])
    expect(document.title).toBe('制星補運文疏 民國 116 年安斗的戶 第 1–215 戶')
  })

  it('names the bagua scope by its year when the batch has no range', async () => {
    wenshu.mockResolvedValue(batch)
    await renderAt('/print/wenshu?scope=BAGUA&year=2026')

    expect(wenshu).toHaveBeenCalledExactlyOnceWith({ scope: 'BAGUA', year: 2026 })
    expect(document.title).toBe('制星補運文疏 民國 115 年安斗的戶')
  })

  it('prints one household by id, dating 天運 in the same year as 今涓 rather than the lamp year', async () => {
    wenshu.mockResolvedValue({ ...batch, householdNumber: 3, year: 2027, ganzhiYear: '丁未', sheets: batch.sheets.slice(0, 2) })
    await renderAt('/print/wenshu?householdId=9&year=2027&ritualYear=丙午&ritualMonth=十一&ritualDay=初五')

    expect(wenshu).toHaveBeenCalledExactlyOnceWith({ householdId: 9, year: 2027 })
    expect(document.title).toBe('制星補運文疏 第 3 戶')
    expect([...container.querySelectorAll<HTMLElement>('.wenshu-sheet')].map((s) => s.dataset.label)).toEqual(['林戶長（制劍鋒）', '林女兒（補財庫）'])
    expect(container.querySelector<HTMLInputElement>('input[aria-label="天運年"]')?.value).toBe('丙午')
    expect(container.querySelector('[data-print-notice]')).toBeNull()
  })

  it('prints typed digits in the dates as Chinese numerals', async () => {
    wenshu.mockResolvedValue({ ...batch, sheets: batch.sheets.slice(0, 1) })
    await renderAt('/print/wenshu?scope=BAGUA&year=2026&ritualYear=乙巳&ritualMonth=12&ritualDay=7&petitionYear=乙巳&petitionMonth=12&petitionDay=')

    const text = container.querySelector('.wenshu-sheet')!.textContent!
    expect(text).toContain('今涓 乙巳 年 十二 月 初七 日虔備')
    expect(text).toMatch(/天運乙巳年十二月　　日暨閤家/)
    expect(text).not.toMatch(/[0-9]/)
    expect(container.querySelector<HTMLInputElement>('input[aria-label="今涓月"]')?.value).toBe('12')
  })

  it('warns when 今涓 and 天運 are in different years', async () => {
    wenshu.mockResolvedValue(batch)
    await renderAt('/print/wenshu?scope=BAGUA&year=2026&ritualYear=乙巳&ritualMonth=12&ritualDay=7&petitionYear=丙午&petitionMonth=十二')

    expect(container.querySelector('[data-wenshu-controls] [data-print-notice]')?.textContent).toBe('今涓是乙巳年、天運是丙午年，兩個年份不一樣。文疏當天辦當天上，請改成同一年再印。')
  })

  it('keeps the date toolbar in its own block outside the scrolling preview', async () => {
    wenshu.mockResolvedValue(batch)
    await renderAt('/print/wenshu?scope=BAGUA&year=2026')

    const controls = container.querySelector('[data-wenshu-controls]')!
    const preview = container.querySelector('[data-wenshu-preview]')!
    expect(controls.querySelector('[data-print-toolbar]')).not.toBeNull()
    expect(controls.contains(preview) || preview.contains(controls)).toBe(false)
    expect(controls.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(preview.querySelectorAll('.wenshu-sheet')).toHaveLength(4)
  })

  it('writes a composed 天運 year into the URL only after the IME finishes', async () => {
    wenshu.mockResolvedValue(batch)
    await renderAt('/print/wenshu?scope=BAGUA&year=2026')
    const input = container.querySelector<HTMLInputElement>('input[aria-label="天運年"]')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const typeText = (text: string) => act(() => {
      setValue.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })

    act(() => { input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })) })
    typeText('丙午ㄧ')
    expect(input.value).toBe('丙午ㄧ')
    expect(new URLSearchParams(search).get('petitionYear')).toBeNull()

    typeText('丙午一')
    await act(async () => { input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '一' })) })
    expect(new URLSearchParams(search).get('petitionYear')).toBe('丙午一')
    expect(input.value).toBe('丙午一')
  })

  it('lists only the first few cut sheets so the notice does not push the preview away', async () => {
    const sheets = Array.from({ length: 7 }, (_, i) => person(i + 1, 10 + i, `王${i + 1}`, null))
    wenshu.mockResolvedValue({ ...batch, sheets })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { left: this.hasAttribute('data-ws-body') ? 0 : -10 } as DOMRect
    })
    await renderAt('/print/wenshu?scope=BAGUA&year=2026')

    expect(container.querySelector('[data-wenshu-controls] [data-print-notice]')?.textContent)
      .toMatch(/^第 10 戶王1、第 11 戶王2、第 12 戶王3、第 13 戶王4、第 14 戶王5 等 7 張 的文疏太長/)
  })

  it('says so when the scope has no bagua lamp to print', async () => {
    wenshu.mockResolvedValue({ ...batch, sheets: [] })
    await renderAt('/print/wenshu?scope=BAGUA&year=2026')

    expect(container.querySelector('[data-wenshu-preview] .page')?.textContent).toBe('這個範圍沒有安八卦斗')
  })

  it.each([
    '/print/wenshu?scope=NOPE&year=2026', '/print/wenshu?memberId=5', '/print/wenshu?scope=BAGUA&year=2026&from=0&to=200',
    '/print/wenshu?scope=BAGUA&year=2026&from=201', '/print/wenshu?scope=BAGUA&year=2026&from=9&to=3',
    '/print/wenshu?scope=LIT&year=2026', '/print/wenshu?scope=ALL&year=2026',
  ])('rejects %s, which has no valid scope, range or household', async (url) => {
    await renderAt(url)

    expect(wenshu).not.toHaveBeenCalled()
    expect(container.textContent).toBe('網址的列印範圍或戶不對')
  })
})
