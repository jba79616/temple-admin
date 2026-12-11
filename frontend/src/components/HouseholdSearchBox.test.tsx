// @vitest-environment jsdom
import { MemoryRouter, Route, Routes, useParams } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdSummary, OrderView } from '../api/types'
import SavedBanner from '../pages/household/SavedBanner'
import { flush, key, mount, type, type Mounted } from '../testing/dom'
import HouseholdSearchBox from './HouseholdSearchBox'

const { search } = vi.hoisted(() => ({ search: vi.fn() }))
vi.mock('../api', () => ({ households: { search } }))

const summary = (id: number, headName: string, address: string, matchNote: string | null = null): HouseholdSummary => ({
  id, householdNumber: 100 + id, headName, cityDistrict: '雲林縣元長鄉', address, memberCount: 3, lanternCount: 0, phone: null, matchNote,
})
const ROWS = [summary(1, '林新庄', '新吉村新庄88號'), summary(2, '陳大同', '客厝村1號', '成員 陳小妹住 臺北市大同區新庄88號')]

function HouseholdRoute() {
  const { id } = useParams()
  return <div id="opened">戶 {id}</div>
}

let m: Mounted
beforeEach(() => {
  m = mount()
  search.mockResolvedValue(ROWS)
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render(node: React.ReactNode) {
  await m.render(
    <MemoryRouter initialEntries={['/households/9']}>
      <Routes>
        <Route path="/households/9" element={node} />
        <Route path="/households/:id" element={<HouseholdRoute />} />
      </Routes>
    </MemoryRouter>,
  )
}

const input = () => m.container.querySelector<HTMLInputElement>('input[type="search"]')!
const options = () => [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent)

describe('HouseholdSearchBox', () => {
  it('searches by name or address as you type and shows the address and which member matched', async () => {
    await render(<HouseholdSearchBox id="hq" label="找戶" />)
    input().focus()
    await type(input(), '新庄88')
    await flush(200)
    expect(search).toHaveBeenCalledWith('新庄88')
    expect(options()).toEqual([
      '戶 101 林新庄雲林縣元長鄉新吉村新庄88號3 人',
      '戶 102 陳大同雲林縣元長鄉客厝村1號｜成員 陳小妹住 臺北市大同區新庄88號3 人',
    ])
    // review N1：cmdk 預設把清單念成 "Suggestions"
    expect(document.querySelector('[role="listbox"]')!.getAttribute('aria-label')).toBe('符合的戶')
  })

  it('opens the highlighted household with Enter (the first one by default)', async () => {
    await render(<HouseholdSearchBox id="hq" label="找戶" />)
    input().focus()
    await type(input(), '新庄')
    await flush(200)
    await key(input(), 'ArrowDown')
    await key(input(), 'Enter')
    expect(m.container.querySelector('#opened')!.textContent).toBe('戶 2')
  })

  it('Enter before the results arrive still opens the first match', async () => {
    await render(<HouseholdSearchBox id="hq" label="找戶" />)
    input().focus()
    await type(input(), '林新庄')
    await key(input(), 'Enter')
    await flush()
    expect(m.container.querySelector('#opened')!.textContent).toBe('戶 1')
  })

  it('says so when nothing matches', async () => {
    search.mockResolvedValue([])
    await render(<HouseholdSearchBox id="hq" label="找戶" />)
    input().focus()
    await type(input(), '火星')
    await flush(200)
    expect(options()).toEqual(['找不到符合的戶'])
  })
})

describe('saved banner', () => {
  const order = { id: 31, kind: 'COUNTER', status: 'ACTIVE', totalDue: 600, payments: [{ kind: 'CASH', amount: 600 }],
    items: [{ action: 'ADD', reversal: false }] } as unknown as OrderView

  it('keeps the print button and puts the cursor in a search box for the next household', async () => {
    await render(<SavedBanner order={order} />)
    expect(m.container.textContent).toContain('已存檔並收款：單號 #31')
    expect(m.container.querySelector('a[href="/print/cards?orderId=31"]')!.textContent).toBe('列印本單安燈卡')
    expect(document.activeElement).toBe(input())
    expect(input().id).toBe('next-q')

    await type(input(), '陳大同')
    await flush(200)
    await key(input(), 'ArrowDown')
    await key(input(), 'Enter')
    expect(m.container.querySelector('#opened')!.textContent).toBe('戶 2')
  })
})
