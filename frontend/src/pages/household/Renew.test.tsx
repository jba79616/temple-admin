// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdDetail, LastYearView, LightType, MemberView } from '../../api/types'
import { ConfirmProvider } from '../../components/confirm'
import { TooltipProvider } from '../../components/ui/tooltip'
import { click, flush, key, mount, type Mounted } from '../../testing/dom'
import HouseholdPage from '../HouseholdPage'

const api = vi.hoisted(() => ({ lastYear: vi.fn(), get: vi.fn(), types: vi.fn(), byHousehold: vi.fn(), create: vi.fn(), status: vi.fn(), mailing: vi.fn(), search: vi.fn() }))
const toast = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
vi.mock('../../api', () => ({
  households: { get: api.get, search: api.search, addMember: vi.fn(), lastYear: api.lastYear },
  lightTypes: { list: api.types },
  orders: { byHousehold: api.byHousehold, create: api.create },
  closings: { status: api.status },
  mailing: { byHousehold: api.mailing },
  members: { setHead: vi.fn(), restore: vi.fn() },
}))
vi.mock('../../lib/auth', () => ({ useAuth: () => ({ me: { role: 'STAFF', displayName: '櫃台甲' } }) }))

const lt = (id: number, name: string, price: number, over: Partial<LightType> = {}): LightType =>
  ({ id, category: 'GENERAL', name, shortName: name.slice(0, 2), price, taisui: false, sortOrder: id, active: true, legacyCode: null, ...over })
const TYPES = [lt(1, '光明燈', 300), lt(2, '文昌燈', 400), lt(3, '太歲燈', 500, { taisui: true }),
  lt(21, '補財庫', 600, { category: 'BAGUA', sortOrder: 11 }), lt(22, '制病符', 600, { category: 'BAGUA', sortOrder: 12 }),
  lt(99, '八卦轉運斗（舊資料）', 500, { category: 'BAGUA', sortOrder: 99, active: false, legacyCode: 'bagua', shortName: '八卦轉運斗' })]
const member = (id: number, name: string, over: Partial<MemberView> = {}) =>
  ({ id, householdId: 1, name, head: false, gender: 'M', sortOrder: id, birthText: '吉', zodiac: null, taisui: null, birthMonthIsLeap: false, deleted: false, ...over }) as MemberView
const DETAIL = {
  id: 1, householdNumber: 7, city: '雲林縣', district: '元長鄉', address: '中正路1號', phone: null, contactNote: null, notes: null, douHeadName: null, year: 2027,
  // 王大今年已安光明；王二今年犯太歲；王三去年安了太歲、今年沒犯
  members: [member(11, '王大', { head: true }), member(12, '王二', { taisui: '犯太歲' }), member(13, '王三')],
  records: [{ memberId: 11, lightTypeId: 1, unitPrice: 300 }],
  deletedMembers: [{ id: 14, name: '王四', gender: 'F', birthText: '吉', deletedAt: '2026-11-01T00:00:00Z', deleteReason: '過世' }],
} as HouseholdDetail
const rec = (memberId: number, lightTypeId: number) => ({ memberId, lightTypeId, unitPrice: 300 })
const LAST: LastYearView = {
  year: 2026,
  records: [rec(11, 1), rec(11, 2), rec(12, 1), rec(13, 1), rec(13, 3), rec(13, 99),
    // 已刪除的王四：後端已經不給，這裡故意放進來，前端也要略過
    rec(14, 1)],
}

let m: Mounted
beforeEach(() => {
  window.scrollTo = () => {}
  api.get.mockResolvedValue(DETAIL)
  api.lastYear.mockResolvedValue(LAST)
  api.types.mockResolvedValue(TYPES)
  api.byHousehold.mockResolvedValue([])
  api.status.mockResolvedValue({ closed: false })
  api.mailing.mockResolvedValue([])
  api.search.mockResolvedValue([])
  api.create.mockResolvedValue({ id: 9, totalDue: 0, paid: 0, items: [], payments: [] })
  m = mount()
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render() {
  const router = createMemoryRouter([{ path: '/households/:id', element: <HouseholdPage /> }], { initialEntries: ['/households/1'] })
  await m.render(<TooltipProvider><ConfirmProvider><RouterProvider router={router} /></ConfirmProvider></TooltipProvider>)
  await flush(10)
}

const renewButton = () => document.querySelector<HTMLButtonElement>('button[data-renew]')!
const chip = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const st = (label: string) => chip(label).dataset.status
const due = () => document.querySelector('[data-testid=due]')!.textContent
const press = (k: string) => key(document.activeElement ?? document.body, k)
const lines = () => [...document.querySelectorAll('[data-testid=charge-lines] > div')].map((d) => d.textContent)

describe('照去年 on the household page', () => {
  it('sits with the other whole-household buttons, says how much it brings, and shows R', async () => {
    await render()
    expect(api.lastYear).toHaveBeenCalledWith(1)
    const b = renewButton()
    // 王大文昌、王二光明、王三光明 3 格＋王二犯太歲建議 1 格＋王三斗型待選 1 人
    expect(b.textContent).toBe('照去年（5）R')
    expect(b.disabled).toBe(false)
    expect(b.getAttribute('aria-pressed')).toBe('false')
    expect(b.closest('div')!.textContent).toContain('套用建議')
  })

  it('R brings last year in as this year\'s new lamps, 太歲 by this year\'s suggestion, and skips deleted members', async () => {
    await render()
    await press('r')
    expect(st('王大 光明燈')).toBe('existing') // 今年已安，不重複
    expect(st('王大 文昌燈')).toBe('add')
    expect(chip('王大 文昌燈').textContent).toContain('去年')
    expect(st('王二 光明燈')).toBe('add')
    expect(st('王二 太歲燈')).toBe('add')
    expect(chip('王二 太歲燈').textContent).toContain('建議')
    expect(st('王三 光明燈')).toBe('add')
    expect(st('王三 太歲燈')).toBe('none') // 去年安了、今年沒犯，不照去年
    expect(document.querySelector('[data-member-id="14"]')).toBeNull()
    expect(due()).toBe('NT$ 1,500')
    expect(lines().join('|')).not.toContain('王四')

    const b = renewButton()
    expect(b.textContent).toBe('取消照去年R')
    expect(b.getAttribute('aria-pressed')).toBe('true')
    // 套用建議已經被照去年做掉了
    expect(document.body.textContent).toContain('建議都已安')
  })

  it('marks legacy 八卦斗 as 去年有斗 for the counter to pick, with a reminder that does not block saving', async () => {
    await render()
    await click(renewButton())
    const bagua = chip('王三 八卦斗')
    expect(bagua.dataset.status).toBe('hint')
    expect(bagua.textContent).toContain('去年有斗')
    expect(document.querySelector('[data-testid=bagua-to-pick]')!.textContent).toContain('王三')
    expect(lines().join('|')).not.toContain('八卦')

    // 選了斗型以後提醒就消失
    bagua.focus()
    await press('b')
    const item = [...document.querySelectorAll<HTMLElement>('[cmdk-item]')].find((el) => el.textContent?.includes('補財庫'))!
    await click(item)
    await press('Escape')
    expect(chip('王三 八卦斗').dataset.status).toBe('add')
    expect(chip('王三 八卦斗').title).toContain('補財庫')
    expect(document.querySelector('[data-testid=bagua-to-pick]')).toBeNull()
  })

  it('pressing again (button or R) cancels only what it brought in, keeping cells changed by hand', async () => {
    await render()
    await press('R')
    await click(chip('王三 光明燈')) // 王三今年不安光明
    await click(chip('王三 文昌燈')) // 改安文昌
    expect(due()).toBe('NT$ 1,600')
    await press('r')
    expect(st('王大 文昌燈')).toBe('none')
    expect(st('王二 光明燈')).toBe('none')
    expect(st('王二 太歲燈')).toBe('hint')
    expect(st('王三 文昌燈')).toBe('add')
    expect(chip('王三 八卦斗').dataset.status).toBe('none')
    expect(due()).toBe('NT$ 400')
    expect(renewButton().textContent).toBe('照去年（5）R') // 王三光明剛剛手動取消了，再按又會帶回來
  })

  it('saves through the normal confirm with only the new lamps, like any other ticks', async () => {
    await render()
    await press('r')
    await key(document.body, 'Enter', { ctrlKey: true })
    await flush()
    await click(document.getElementById('confirm-save')!)
    await flush(10)
    const items = api.create.mock.calls[0][0].items
    expect(items.map((i: { memberId: number; lightTypeId: number; action: string }) => `${i.memberId}:${i.lightTypeId}:${i.action}`).sort())
      .toEqual(['11:2:ADD', '12:1:ADD', '12:3:ADD', '13:1:ADD'])
  })

  it('is disabled with 去年沒有安燈紀錄 when last year has nothing, and R says so', async () => {
    api.lastYear.mockResolvedValue({ year: 2026, records: [rec(14, 1)] }) // 只有已刪除成員的
    await render()
    const b = renewButton()
    expect(b.textContent).toContain('去年沒有安燈紀錄')
    expect(b.disabled).toBe(true)
    await press('r')
    expect(toast.info).toHaveBeenCalledWith('去年沒有安燈紀錄')
    expect(due()).toBe('NT$ 0')
  })

  it('is disabled when everything from last year is already lit this year', async () => {
    api.lastYear.mockResolvedValue({ year: 2026, records: [rec(11, 1)] })
    api.get.mockResolvedValue({ ...DETAIL, members: DETAIL.members.map((x) => ({ ...x, taisui: null })) })
    await render()
    expect(renewButton().disabled).toBe(true)
    expect(renewButton().textContent).toContain('去年的都已安')
  })

  it('does not fire from a text box', async () => {
    await render()
    const input = document.querySelector<HTMLInputElement>('input')!
    input.focus()
    await key(input, 'r')
    expect(due()).toBe('NT$ 0')
  })
})
