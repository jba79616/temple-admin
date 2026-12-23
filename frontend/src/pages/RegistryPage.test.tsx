// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdRow, MemberRow, PageView } from '../api/types'
import { buttonByText, click, flush, key, mount, type, type Mounted } from '../testing/dom'
import RegistryPage from './RegistryPage'

const { members, households, deletedHouseholds, restore } = vi.hoisted(() => ({ members: vi.fn(), households: vi.fn(), deletedHouseholds: vi.fn(), restore: vi.fn() }))
vi.mock('../api', () => ({ registry: { members, households, deletedHouseholds }, households: { restore } }))
vi.mock('../lib/config', () => ({ useConfig: () => ({ currentYear: 2027 }) }))

const row = (id: number, name: string, head = false): MemberRow => ({
  id, householdId: 1, householdNumber: 5, name, gender: 'M', head, birthText: '吉', zodiac: null, taisui: null,
  cityDistrict: '新北市新莊區', address: '中和街59巷10弄7號', phone: null, lanterns: [],
})
const page = <T,>(items: T[], total = items.length): PageView<T> => ({ items, page: 0, size: 10, total, totalPages: Math.ceil(total / 10) })
const household: HouseholdRow = {
  id: 1, householdNumber: 5, headId: 11, headName: '李戶長', headBirthText: '吉', headZodiac: null, headTaisui: null, cityDistrict: '新北市新莊區',
  address: '中和街59巷10弄7號', phone: null, memberCount: 2, lanternCount: 0, members: [row(11, '李戶長', true), row(12, '李中和')],
  deletedAt: null, deleteReason: null,
}

let m: Mounted
beforeEach(() => {
  m = mount()
  members.mockResolvedValue(page([row(11, '李戶長', true)], 1))
  households.mockResolvedValue(page([household]))
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render(path = '/registry') {
  const router = createMemoryRouter([{ path: '/registry', element: <RegistryPage /> }], { initialEntries: [path] })
  await m.render(<RouterProvider router={router} />)
  return router
}

const searchBox = () => m.container.querySelector<HTMLInputElement>('#registry-q')!

describe('registry search', () => {
  it('searches names, addresses, phones and numbers from one box, keeping it in the URL and going back to page 1', async () => {
    const router = await render('/registry?view=members&lit=false&page=3')
    expect(members).toHaveBeenLastCalledWith(3, false, '')

    await type(searchBox(), '中和街')
    await flush(300)
    expect(members).toHaveBeenLastCalledWith(0, false, '中和街')
    expect(router.state.location.search).toBe('?view=members&lit=false&page=0&q=%E4%B8%AD%E5%92%8C%E8%A1%97')
    expect(m.container.textContent).toContain('共 1 筆')

    await type(searchBox(), '')
    await flush(300)
    expect(members).toHaveBeenLastCalledWith(0, false, '')
    expect(router.state.location.search).toBe('?view=members&lit=false&page=0')
  })

  it('works with the household view and the lit filter, and opens every household so the matching member shows', async () => {
    await render('/registry?view=households&lit=true&page=0&q=李中和')
    expect(searchBox().value).toBe('李中和')
    expect(households).toHaveBeenLastCalledWith(0, true, '李中和')
    expect(m.container.textContent).toContain('李中和')
    expect(m.container.querySelector('button[aria-label$="同戶成員"]')!.getAttribute('aria-expanded')).toBe('true')

    await click(buttonByText(m.container, '人員（照編號）')!)
    expect(members).toHaveBeenLastCalledWith(0, true, '李中和')
  })

  it('says nothing matched', async () => {
    members.mockResolvedValue(page([]))
    await render('/registry?q=火星')
    expect(m.container.textContent).toContain('找不到符合「火星」的人')
  })
})

describe('registry paging', () => {
  it('jumps to a typed page, keeps it in the URL, and a new search goes back to page 1', async () => {
    members.mockImplementation(async (p: number) => ({ ...page([row(11 + p, `第${p + 1}頁的人`)], 4000), page: p }))
    const router = await render('/registry?view=members&lit=false&page=0')
    expect(m.container.textContent).toContain('共 4000 筆 · 第 1 / 共 400 頁')
    const jump = m.container.querySelector<HTMLInputElement>('input[aria-label="跳到第幾頁"]')!
    await type(jump, '250')
    await key(jump, 'Enter')
    await flush()
    expect(members).toHaveBeenLastCalledWith(249, false, '')
    expect(router.state.location.search).toBe('?view=members&lit=false&page=249')
    expect(m.container.textContent).toContain('第 250 / 共 400 頁')

    await type(m.container.querySelector<HTMLInputElement>('input[aria-label="跳到第幾頁"]')!, '5000')
    await key(m.container.querySelector<HTMLInputElement>('input[aria-label="跳到第幾頁"]')!, 'Enter')
    await flush()
    expect(router.state.location.search).toBe('?view=members&lit=false&page=399')

    await click(m.container.querySelector<HTMLButtonElement>('button[aria-label="第一頁"]')!)
    await flush()
    expect(router.state.location.search).toBe('?view=members&lit=false&page=0')
    await click(m.container.querySelector<HTMLButtonElement>('button[aria-label="最後一頁"]')!)
    await flush()
    expect(router.state.location.search).toBe('?view=members&lit=false&page=399')

    await type(searchBox(), '中和街')
    await flush(300)
    expect(members).toHaveBeenLastCalledWith(0, false, '中和街')
    expect(router.state.location.search).toContain('page=0')
  })
})

describe('deleted households', () => {
  it('lists them with time and reason, and restores one with a single click', async () => {
    deletedHouseholds.mockResolvedValue(page([{ ...household, deletedAt: '2026-12-23T10:00:00+08:00', deleteReason: '重複建檔' }]))
    restore.mockResolvedValue({})
    await render()
    await click(buttonByText(m.container, '已刪除的戶')!)
    await flush()
    expect(deletedHouseholds).toHaveBeenLastCalledWith(0, '')
    expect(m.container.textContent).toContain('重複建檔')
    expect(m.container.querySelector('#lit')).toBeNull()

    deletedHouseholds.mockResolvedValue(page([]))
    await click(buttonByText(m.container, '復原整戶')!)
    await flush()
    expect(restore).toHaveBeenCalledWith(1)
    expect(m.container.textContent).toContain('沒有已刪除的戶')
  })
})
