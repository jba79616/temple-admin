// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChantList, ChantPerson } from '../../api/types'
import ChantListPrint from './ChantListPrint'
import { CHANT } from './layout'

const { chantList } = vi.hoisted(() => ({ chantList: vi.fn() }))
vi.mock('../../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../api')>()), print: { chantList } }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const people = (n: number, name: string): ChantPerson[] => Array.from({ length: n }, (_, i) => ({
  number: i + 1, householdNumber: i + 1, name: `${name}${i + 1}`, gender: 'F', ganzhi: '壬午', leap: false, month: 12, day: 29, hour: '子',
  birthIncomplete: false,
}))

const list: ChantList = {
  templeName: '無極聖殿', year: 2026, rocYear: 115, ganzhiYear: '丙午',
  sheets: [
    { key: '1', title: '光明', people: [
      { number: 1, householdNumber: 3, name: '林妙', gender: 'F', ganzhi: '壬午', leap: true, month: 9, day: 9, hour: '未', birthIncomplete: false },
      { number: 2, householdNumber: 3, name: '林沒生辰', gender: 'M', ganzhi: null, leap: false, month: null, day: 3, hour: null, birthIncomplete: true },
    ] },
    { key: '2', title: '文昌', people: [] },
    { key: '3', title: '太歲', people: people(10, '太') },
    { key: 'BAGUA', title: '八卦', people: people(1, '卦') },
  ],
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  chantList.mockResolvedValue(list)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.resetAllMocks()
})

async function renderAt(url: string) {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/print/chant-list" element={<ChantListPrint />} /></Routes></MemoryRouter>)
  })
}

const sheets = () => Array.from(container.querySelectorAll<HTMLElement>('[data-chant-sheet]'))
const cells = (row: Element) => Array.from(row.children).map((c) => c.textContent)

describe('ChantListPrint', () => {
  it('prints every lamp from a new page, nine rows a page, numbered from 1 per lamp, skipping empty lamps', async () => {
    await renderAt('/print/chant-list?year=2026')

    expect(chantList).toHaveBeenCalledExactlyOnceWith(2026)
    expect(sheets().map((s) => s.dataset.chantSheet)).toEqual(['光明', '太歲', '太歲', '八卦'])
    expect(sheets().map((s) => s.querySelectorAll('[data-chant-row]').length)).toEqual([2, CHANT.rowsPerPage, 1, 1])
    expect(cells(sheets()[2].querySelector('[data-chant-row]')!)[0]).toBe('10')
    expect(cells(sheets()[3].querySelector('[data-chant-row]')!)[0]).toBe('1')
    const toolbar = container.querySelector('[data-print-toolbar]')?.textContent
    expect(toolbar).toContain('民國 115 年 丙午')
    expect(toolbar).toContain('光明 2 人、文昌 0 人、太歲 10 人、八卦 1 人')
    expect(toolbar).toContain('生辰不完整 1 列')
    expect(document.title).toBe('頌經名冊 民國115年')
  })

  it('reads 序號、窄欄、姓名、干支年、月月、日日、時時生 left to right and leaves missing birth parts blank', async () => {
    await renderAt('/print/chant-list?year=2026&sheet=1')
    const [full, blank] = Array.from(container.querySelectorAll('[data-chant-row]'))

    expect(cells(full)).toEqual(['1', '', '林　妙', '壬午', '年', '閏9', '月', '9', '日', '未', '時生'])
    expect(cells(blank)).toEqual(['2', '', '林沒生辰', '', '年', '', '月', '3', '日', '', '時生'])
    expect(document.title).toBe('頌經名冊 光明 民國115年')
  })

  it('sizes the rows and type like the Excel template', async () => {
    await renderAt('/print/chant-list?year=2026&sheet=1')
    const row = container.querySelector<HTMLElement>('[data-chant-row]')!
    const col = (name: string) => row.querySelector<HTMLElement>(`[data-col="${name}"]`)!

    expect(row.style.height).toBe(`${49.5 * 25.4 / 72}mm`)
    expect(col('number').style.fontSize).toBe('16pt')
    expect(col('name').style.fontSize).toBe('36pt')
    expect(col('month').style.textAlign).toBe('right')
    expect(row.className).toContain('font-bold')
  })

  it('prints only the requested lamp', async () => {
    await renderAt('/print/chant-list?year=2026&sheet=BAGUA')
    expect(sheets().map((s) => s.dataset.chantSheet)).toEqual(['八卦'])
  })

  it('says so when the requested lamp is unknown', async () => {
    await renderAt('/print/chant-list?year=2026&sheet=99')
    expect(container.querySelector('.error')?.textContent).toBe('找不到這種燈的名冊')
  })
})
