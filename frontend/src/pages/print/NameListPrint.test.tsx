// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NameList } from '../../api/types'
import NameListPrint, { petitionYearText } from './NameListPrint'

const { nameList } = vi.hoisted(() => ({ nameList: vi.fn() }))
vi.mock('../../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../api')>()), print: { nameList } }))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const list: NameList = {
  templeName: '無極聖殿', year: 2027, rocYear: 116, ganzhiYear: '丁未', lightTypeName: '光明燈', title: '安奉 光明燈 善信名單', prayerMonth: '十二',
  groups: [{ householdNumber: 3, rows: [{ name: '林戶長', gender: 'M', birthYear: '壬辰', birthMonth: '12', birthDay: '9', birthHour: '子', address: '臺北市大安區復興南路1號' }] }],
}

let container: HTMLDivElement
let root: Root
let search = ''
function Search() {
  search = useLocation().search
  return null
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00+08:00'), toFake: ['Date'] })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  nameList.mockResolvedValue(list)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.resetAllMocks()
})

async function renderAt(url: string) {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/print/name-list" element={<><NameListPrint /><Search /></>} /></Routes></MemoryRouter>)
  })
}

const footerYear = () => container.querySelector('[data-petition-year]')?.textContent
const input = () => container.querySelector<HTMLInputElement>('input[aria-label="天運年"]')!

describe('NameListPrint 天運年', () => {
  it('defaults to this lunar year (the ceremony year) rather than the lantern year, and pins it in the URL for the PDF', async () => {
    await renderAt('/print/name-list?year=2027&lightTypeId=1')

    expect(nameList).toHaveBeenCalledExactlyOnceWith({ lightTypeId: 1 }, 2027)
    expect(footerYear()).toBe('丙午')
    expect(input().value).toBe('丙午')
    expect(new URLSearchParams(search).get('petitionYear')).toBe('丙午')
    expect(container.querySelector('[data-print-toolbar]')?.textContent).toContain('民國 116 年 丁未')
  })

  it('prints the year carried in the URL and lets it be edited without reloading the list', async () => {
    await renderAt('/print/name-list?year=2027&lightTypeId=1&petitionYear=乙巳')
    expect(footerYear()).toBe('乙巳')

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), '116')
      input().dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(new URLSearchParams(search).get('petitionYear')).toBe('116')
    expect(footerYear()).toBe('丁未')
    expect(nameList).toHaveBeenCalledTimes(1)
  })

  it('turns a typed ROC or western year into its stem-branch year', () => {
    expect(petitionYearText('115')).toBe('丙午')
    expect(petitionYearText('2027')).toBe('丁未')
    expect(petitionYearText('丙午')).toBe('丙午')
  })
})
