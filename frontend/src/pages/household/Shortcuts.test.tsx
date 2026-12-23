// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdDetail, LightType, MemberView } from '../../api/types'
import { ConfirmProvider } from '../../components/confirm'
import { TooltipProvider } from '../../components/ui/tooltip'
import { blur, click, flush, focus, key, mount, tabStops, type, type Mounted } from '../../testing/dom'
import HouseholdPage from '../HouseholdPage'

const api = vi.hoisted(() => ({ lastYear: vi.fn(), get: vi.fn(), types: vi.fn(), byHousehold: vi.fn(), create: vi.fn(), status: vi.fn(), mailing: vi.fn(), search: vi.fn() }))
vi.mock('../../api', () => ({
  households: { get: api.get, search: api.search, addMember: vi.fn(), lastYear: api.lastYear },
  lightTypes: { list: api.types },
  orders: { byHousehold: api.byHousehold, create: api.create },
  closings: { status: api.status },
  mailing: { byHousehold: api.mailing },
  members: { setHead: vi.fn(), restore: vi.fn() },
}))
vi.mock('../../lib/auth', () => ({ useAuth: () => ({ me: { role: 'ADMIN', displayName: '櫃台甲' } }) }))

const lt = (id: number, name: string, price: number, over: Partial<LightType> = {}): LightType =>
  ({ id, category: 'GENERAL', name, shortName: name.slice(0, 2), price, taisui: false, sortOrder: id, active: true, legacyCode: null, ...over })
const member = (id: number, name: string, over: Partial<MemberView> = {}) =>
  ({ id, householdId: 1, name, head: false, gender: 'M', sortOrder: id, birthText: '吉', zodiac: null, taisui: null, birthMonthIsLeap: false, deleted: false, ...over }) as MemberView
const DETAIL = {
  id: 1, householdNumber: 7, city: '雲林縣', district: '元長鄉', address: '中正路1號', phone: null, contactNote: null, notes: null, douHeadName: null, year: 2026,
  members: [member(11, '王大', { head: true }), member(12, '王二', { taisui: '犯太歲' }), member(13, '王三', { taisui: '沖太歲' })],
  // 王三今年已安太歲燈：套用建議不重複勾
  records: [{ memberId: 13, lightTypeId: 2, unitPrice: 500 }], deletedMembers: [], headName: null, deletedAt: null, deleteReason: null,
} as HouseholdDetail
const TYPES = [lt(1, '光明燈', 300), lt(2, '太歲燈', 500, { taisui: true }), lt(3, '文昌燈', 400),
  lt(21, '補財庫', 100, { category: 'BAGUA', shortName: '補財', legacyCode: '01' }), lt(22, '制病符', 100, { category: 'BAGUA', shortName: '病符', legacyCode: '08' })]

let m: Mounted
beforeEach(() => {
  window.scrollTo = () => {}
  api.get.mockResolvedValue(DETAIL)
  api.lastYear.mockResolvedValue({ year: 2025, records: [] })
  api.types.mockResolvedValue(TYPES)
  api.byHousehold.mockResolvedValue([])
  api.status.mockResolvedValue({ closed: false })
  api.mailing.mockResolvedValue([])
  api.search.mockResolvedValue([])
  m = mount()
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render() {
  const router = createMemoryRouter([{ path: '/households/:id', element: <HouseholdPage /> }, { path: '/members/:id', element: <p>member page</p> }], { initialEntries: ['/households/1'] })
  await m.render(<TooltipProvider><ConfirmProvider><RouterProvider router={router} /></ConfirmProvider></TooltipProvider>)
  await flush(10)
}

const chip = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const st = (label: string) => chip(label).dataset.status
const no = (name: string) => document.querySelector<HTMLInputElement>(`[data-member-row] input[aria-label="${name} 八卦斗編號"]`)!
const due = () => document.querySelector('[data-testid=due]')!.textContent
const active = () => document.activeElement as HTMLElement
const press = (k: string, init: KeyboardEventInit = {}, el: Element = active()) => key(el, k, init)
const shift = (n: number) => press(['!', '@', '#'][n - 1], { shiftKey: true, code: `Digit${n}` })
const open = (sel: string) => document.querySelector(sel)

describe('household keyboard shortcuts', () => {
  it('puts the focus on the first member row when the household opens', async () => {
    await render()
    expect(active().getAttribute('aria-label')).toBe('王大 光明燈')
    expect(active().closest('[data-member-row]')?.getAttribute('data-member-id')).toBe('11')
  })

  it('1, 2, 3 toggle the lamps of the focused row in the on-screen column order, ↓ moves to the next member', async () => {
    await render()
    const headers = [...document.querySelectorAll('thead th')].map((th) => th.textContent)
    expect(headers.slice(2, 5).map((h) => h?.slice(0, 4))).toEqual(['光明燈1', '太歲燈2', '文昌燈3'])
    await press('1')
    expect(st('王大 光明燈')).toBe('add')
    await press('ArrowDown')
    expect(active().getAttribute('aria-label')).toBe('王二 光明燈')
    await press('2')
    expect(st('王二 太歲燈')).toBe('add')
    expect(active().getAttribute('aria-label')).toBe('王二 太歲燈')
    await press('3')
    expect(st('王二 文昌燈')).toBe('add')
    await press('3')
    expect(st('王二 文昌燈')).toBe('none')
    await press('2', {}, chip('王三 光明燈'))
    expect(st('王三 太歲燈')).toBe('remove') // 已安的再按是本次取消
    expect(due()).toBe('NT$ 300')
  })

  it('Shift+1/2/3 press the whole-household buttons, and pressing again undoes only what they ticked', async () => {
    await render()
    await shift(1)
    expect(['王大', '王二', '王三'].map((n) => st(`${n} 光明燈`))).toEqual(['add', 'add', 'add'])
    expect(chip('全戶安光明燈').getAttribute('aria-pressed')).toBe('true')
    await shift(3)
    expect(due()).toBe('NT$ 2,100')
    await shift(1)
    expect(st('王大 光明燈')).toBe('none')
    expect(due()).toBe('NT$ 1,200')
    await shift(2) // 王三已安太歲：只勾王大、王二
    expect(st('王三 太歲燈')).toBe('existing')
    expect(due()).toBe('NT$ 2,200')
  })

  it('S applies the taisui suggestion, marks those cells, and S again cancels them', async () => {
    await render()
    expect(chip('王二 太歲燈').dataset.status).toBe('hint')
    await press('s')
    expect(st('王二 太歲燈')).toBe('add')
    expect(chip('王二 太歲燈').textContent).toContain('建議')
    expect(st('王三 太歲燈')).toBe('existing')
    expect(st('王大 太歲燈')).toBe('none')
    expect(due()).toBe('NT$ 500')
    await press('S')
    expect(st('王二 太歲燈')).toBe('hint')
    expect(due()).toBe('NT$ 0')
  })

  it('B opens the bagua picker: typing filters without toggling lamps, Enter ticks, Esc returns to the row', async () => {
    await render()
    await press('ArrowDown')
    await press('b')
    const input = document.querySelector<HTMLInputElement>('[cmdk-input]')!
    expect(input).not.toBeNull()
    expect(document.activeElement).toBe(input)
    await type(input, '1病符') // 在篩選框打「1」不能切燈
    expect(st('王二 光明燈')).toBe('none')
    await type(input, '病符')
    await key(input, 'Enter')
    expect(document.querySelector('[cmdk-item][data-status=add]')?.textContent).toContain('制病符')
    expect(chip('王二 八卦斗').textContent).toBe('1 型')
    expect(due()).toBe('NT$ 100')
    await key(input, 'Escape')
    await flush(10)
    expect(document.querySelector('[cmdk-input]')).toBeNull()
    expect(active()).toBe(chip('王二 八卦斗'))
  })

  it('N types bagua numbers down the whole household: Enter applies and goes to the next member', async () => {
    await render()
    await press('n')
    expect(active()).toBe(no('王大'))
    await type(no('王大'), '1')
    expect(open('[data-slot=popover-content]')?.textContent).toContain('01 補財庫')
    expect(st('王大 光明燈')).toBe('none')
    await press('Enter')
    expect(chip('王大 八卦斗').textContent).toBe('1 型') // blur 沒有再套用一次把它取消
    expect(no('王大').value).toBe('')
    expect(active()).toBe(no('王二'))
    await press('Enter') // 空的就跳過
    expect(chip('王二 八卦斗').textContent).toBe('八卦')
    await type(no('王三'), '０８、01')
    await press('Enter')
    expect(chip('王三 八卦斗').textContent).toBe('2 型')
    expect(active()).toBe(chip('王三 八卦斗'))
    expect(due()).toBe('NT$ 300')
  })

  it('applies on leaving the box, only adds, and keeps the wrong numbers there', async () => {
    api.get.mockResolvedValue({ ...DETAIL, records: [{ memberId: 11, lightTypeId: 21, unitPrice: 100 }] })
    await render()
    await focus(no('王大'))
    await type(no('王大'), '8 99，1 23')
    await blur(no('王大'))
    expect(no('王大').value).toBe('99 23')
    expect(no('王大').getAttribute('aria-invalid')).toBe('true')
    expect(chip('王大 八卦斗').textContent).toBe('2 型') // 已安的 01 沒被取消，08 新增
    expect(due()).toBe('NT$ 100')
    await focus(no('王大'))
    expect(open('[data-slot=popover-content]')?.textContent).toContain('沒有這個編號：99、23')
    await press('Enter')
    expect(active()).toBe(no('王大'))
    await press('Escape')
    expect(no('王大').value).toBe('')
    await blur(no('王大'))
    expect(due()).toBe('NT$ 100')
  })

  it('brings back a bagua that was going to be cancelled', async () => {
    api.get.mockResolvedValue({ ...DETAIL, records: [{ memberId: 11, lightTypeId: 21, unitPrice: 100 }] })
    await render()
    await press('b')
    await key(document.querySelector('[cmdk-input]')!, 'Enter')
    expect(chip('王大 八卦斗').dataset.status).toBe('remove')
    await key(document.querySelector('[cmdk-input]')!, 'Escape')
    await flush(10)
    await focus(no('王大'))
    await type(no('王大'), '1')
    await press('Enter')
    expect(chip('王大 八卦斗').dataset.status).toBe('existing')
  })

  it('Ctrl+Enter in the number box applies first, and does not open the payment confirm when a number is wrong', async () => {
    await render()
    await focus(no('王大'))
    await type(no('王大'), '1 99')
    await press('Enter', { ctrlKey: true })
    expect(open('[role=dialog]')).toBeNull()
    await type(no('王大'), '8')
    await press('Enter', { ctrlKey: true })
    expect(open('[role=dialog]')?.textContent).toContain('確認收款 NT$ 200 並存檔？')
  })

  it('keeps the number of tab stops per row: the number box takes the place of the bagua button', async () => {
    await render()
    const row = document.querySelector('[data-member-row]')!
    expect(tabStops(row).map((e) => e.getAttribute('aria-label'))).toEqual(['王大 光明燈', '王大 太歲燈', '王大 文昌燈', '王大 八卦斗編號', '王大 的成員動作'])
    await press('ArrowRight', {}, chip('王大 八卦斗'))
    expect(active()).toBe(no('王大'))
    await press('ArrowLeft')
    expect(active()).toBe(chip('王大 八卦斗'))
  })

  it('. opens the row menu with the member actions', async () => {
    await render()
    await press('.')
    const menu = open('[role=menu]')!
    expect(menu.textContent).toContain('王大')
    expect(menu.textContent).toContain('改生辰資料')
    expect(menu.textContent).toContain('已是戶長')
    expect(st('王大 光明燈')).toBe('none')
  })

  it('? opens the shortcut list, and single-key shortcuts do nothing while it is open', async () => {
    await render()
    await press('?', { shiftKey: true, code: 'Slash' })
    expect(open('[role=dialog]')?.textContent).toContain('鍵盤快捷鍵')
    expect(open('[role=dialog]')?.textContent).toContain('切換這位成員的光明燈、太歲燈、文昌燈')
    await press('1', {}, chip('王大 光明燈'))
    await press('s', {}, chip('王大 光明燈'))
    await shift(1)
    expect(st('王大 光明燈')).toBe('none')
    expect(st('王二 太歲燈')).toBe('hint')
  })

  it('does not fire in a text box or while an IME is composing', async () => {
    await render()
    const name = document.querySelector<HTMLInputElement>('#newName')!
    await focus(name)
    for (const k of ['1', 's', 'b', '.', '?']) await press(k, {}, name)
    await key(name, '!', { shiftKey: true, code: 'Digit1' })
    expect(st('王大 光明燈')).toBe('none')
    expect(chip('全戶安光明燈').getAttribute('aria-pressed')).toBe('false')
    expect(open('[role=dialog], [role=menu], [cmdk-input]')).toBeNull()

    await focus(chip('王大 光明燈'))
    await press('1', { isComposing: true })
    await press('s', { isComposing: true })
    expect(st('王大 光明燈')).toBe('none')
    expect(st('王二 太歲燈')).toBe('hint')
  })

  it('Ctrl+Enter still opens the payment confirm from a row, with the focus on 確認收款', async () => {
    await render()
    await press('1')
    await press('Enter', { ctrlKey: true })
    expect(open('[role=dialog]')?.textContent).toContain('確認收款 NT$ 300 並存檔？')
    expect(active().id).toBe('confirm-save')
  })
})

describe('focus after closing a dialog opened from the keyboard', () => {
  it('goes back to the cell after the shortcut list or the payment confirm is closed', async () => {
    await render()
    await press('ArrowDown')
    await press('?', { shiftKey: true, code: 'Slash' })
    await key(open('[role=dialog]')!, 'Escape')
    await flush(10)
    expect(open('[role=dialog]')).toBeNull()
    expect(active()).toBe(chip('王二 光明燈'))
    await press('1')
    expect(st('王二 光明燈')).toBe('add')

    await press('Enter', { ctrlKey: true })
    expect(active().id).toBe('confirm-save')
    await key(active(), 'Escape')
    await flush(10)
    expect(open('[role=dialog]')).toBeNull()
    expect(active()).toBe(chip('王二 光明燈'))
  })
})

describe('member menu', () => {
  it('lists 改生辰資料 as a link and 設為戶長 for non-heads', async () => {
    await render()
    await press('.', {}, chip('王二 光明燈'))
    const menu = open('[role=menu]')!
    expect(menu.querySelector('a[href="/members/12"]')?.textContent).toContain('改生辰資料')
    const setHead = [...menu.querySelectorAll('[role=menuitem]')].find((i) => i.textContent?.includes('設為戶長'))
    expect(setHead?.getAttribute('aria-disabled')).toBeNull()
    await click(setHead!)
  })
})
