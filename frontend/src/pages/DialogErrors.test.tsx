// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdDetail, LightType, MemberView, OrderView, UserView } from '../api/types'
import { ConfirmProvider } from '../components/confirm'
import { TooltipProvider } from '../components/ui/tooltip'
import { buttonByText, click, flush, mount, type, type Mounted } from '../testing/dom'
import LightTypesPage from './LightTypesPage'
import MemberPage from './MemberPage'
import OrderPage from './OrderPage'
import UsersPage from './UsersPage'

// 這些動作改成模態對話框後，失敗訊息還寫在頁面頂端，被對話框的遮罩蓋住，看起來像「按了沒反應」（review G1、G2）。
// 每個對話框失敗時，訊息要出現在對話框裡，對話框留著。

const api = vi.hoisted(() => ({
  orderGet: vi.fn(), orderVoid: vi.fn(), memberGet: vi.fn(), memberRemove: vi.fn(), memberMove: vi.fn(), householdGet: vi.fn(), householdSearch: vi.fn(),
  userList: vi.fn(), userReset: vi.fn(), userUpdate: vi.fn(), typeList: vi.fn(), typeUpdate: vi.fn(),
}))
vi.mock('../api', () => ({
  orders: { get: api.orderGet, void: api.orderVoid, correct: vi.fn() },
  members: { get: api.memberGet, remove: api.memberRemove, move: api.memberMove, update: vi.fn() },
  households: { get: api.householdGet, search: api.householdSearch },
  users: { list: api.userList, resetPassword: api.userReset, update: api.userUpdate, create: vi.fn() },
  lightTypes: { list: api.typeList, update: api.typeUpdate, create: vi.fn() },
}))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ me: { id: 1, role: 'ADMIN', username: 'admin', displayName: '管理員' } }) }))
vi.mock('../lib/config', () => ({ useConfig: () => ({ currentYear: 2026, yearLabel: '115', templeName: '某某宮', configs: [] }) }))

const conflict = (message: string) => Object.assign(new Error(message), { status: 409 })
const member = (id: number, name: string, head = false) =>
  ({ id, householdId: 3, name, head, gender: 'M', sortOrder: id, birthText: '吉', zodiac: null, taisui: null, birthMonthIsLeap: false, deleted: false,
    city: null, district: null, address: null, phone: null, birthGanzhi: null, birthBranch: null, birthMonth: null, birthDay: null, birthHourBranch: null }) as MemberView

let m: Mounted
beforeEach(() => { m = mount() })
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render(path: string, pattern: string, element: ReactNode) {
  const router = createMemoryRouter([{ path: pattern, element }, { path: '*', element: <p>別頁</p> }], { initialEntries: [path] })
  await m.render(<TooltipProvider><ConfirmProvider><RouterProvider router={router} /></ConfirmProvider></TooltipProvider>)
  await flush(10)
}
const dialog = () => document.querySelector<HTMLElement>('[role=dialog]')

describe('order void', () => {
  it('shows the server error inside the still-open void dialog', async () => {
    api.orderGet.mockResolvedValue({ id: 9, status: 'ACTIVE', kind: 'NORMAL', closed: false, householdId: 3, householdNumber: 7, headName: '王大', totalDue: 300, paid: 300,
      balance: 0, items: [], payments: [], correctedByOrderIds: [], createdAt: '2026-12-11T10:00:00+08:00', createdBy: '櫃台' } as unknown as OrderView)
    api.orderVoid.mockRejectedValue(conflict('今天已經日結，不能作廢'))
    await render('/orders/9', '/orders/:id', <OrderPage />)
    await click(buttonByText(document.body, '作廢此單')!)
    await type(document.querySelector<HTMLInputElement>('#vr')!, '打錯戶')
    await click(buttonByText(dialog()!, '確認作廢並退款')!)
    await flush(10)
    expect(dialog()?.textContent).toContain('今天已經日結，不能作廢')
  })
})

describe('member page dialogs', () => {
  beforeEach(() => {
    api.memberGet.mockResolvedValue(member(12, '王二'))
    api.householdGet.mockResolvedValue({ id: 3, householdNumber: 7, city: '雲林縣', district: '元長鄉', address: '中正路1號', members: [member(11, '王大', true), member(12, '王二')], records: [], deletedMembers: [] } as unknown as HouseholdDetail)
  })

  it('shows a failed delete inside the delete dialog', async () => {
    api.memberRemove.mockRejectedValue(conflict('這位成員今年有未作廢的單'))
    await render('/members/12', '/members/:id', <MemberPage />)
    await click(buttonByText(document.body, '刪除')!)
    await type(document.querySelector<HTMLInputElement>('#dr')!, '重複建檔')
    await click(buttonByText(dialog()!, '確認刪除')!)
    await flush(10)
    expect(dialog()?.textContent).toContain('這位成員今年有未作廢的單')
  })

  it('shows a failed move inside the move dialog', async () => {
    api.householdSearch.mockResolvedValue([{ id: 5, householdNumber: 8, headName: '林甲', cityDistrict: '雲林縣元長鄉', address: '', memberCount: 2 }])
    api.memberMove.mockRejectedValue(conflict('目標戶已刪除'))
    await render('/members/12', '/members/:id', <MemberPage />)
    await click(buttonByText(document.body, '移到別戶')!)
    await type(dialog()!.querySelector<HTMLInputElement>('input[aria-label="目標戶"]')!, '林甲')
    await click(buttonByText(dialog()!, '搜尋')!)
    await flush(10)
    await click(buttonByText(dialog()!, '林甲')!)
    await click(buttonByText(document.querySelector('[role=alertdialog]')!, '移過去')!)
    await flush(10)
    expect(dialog()?.textContent).toContain('目標戶已刪除')
  })
})

describe('users', () => {
  const users: UserView[] = [{ id: 1, username: 'admin', displayName: '管理員', role: 'ADMIN', active: true }, { id: 2, username: 'amei', displayName: '阿美', role: 'STAFF', active: true }] as UserView[]

  it('shows a failed password reset inside the reset dialog', async () => {
    api.userList.mockResolvedValue(users)
    api.userReset.mockRejectedValue(conflict('帳號已停用'))
    await render('/users', '/users', <UsersPage />)
    await click(buttonByText(m.container.querySelector('[data-desktop-only]')!.querySelectorAll('tr')[2], '重設密碼')!)
    await type(document.querySelector<HTMLInputElement>('#new-password')!, 'abcdef')
    await click(buttonByText(dialog()!, '重設密碼')!)
    await flush(10)
    expect(dialog()?.textContent).toContain('帳號已停用')
  })

  // review N7：手機卡片要測真的頁面，不是測試裡的假頁面
  it('lets the phone card disable a user', async () => {
    api.userList.mockResolvedValue(users)
    api.userUpdate.mockResolvedValue(users[1])
    await render('/users', '/users', <UsersPage />)
    const card = [...m.container.querySelectorAll('[data-mobile-list] [data-mobile-item]')].find((c) => c.textContent?.includes('amei'))!
    expect(card.textContent).toContain('阿美')
    await click(buttonByText(card, '停用')!)
    expect(api.userUpdate).toHaveBeenCalledWith(2, { displayName: '阿美', role: 'STAFF', active: false })
  })
})

describe('light types (G2)', () => {
  it('keeps the dialog and what was typed when the server rejects the save', async () => {
    const lt: LightType = { id: 3, category: 'GENERAL', name: '文昌燈', shortName: '文昌', price: 400, taisui: false, sortOrder: 3, active: true, legacyCode: null }
    api.typeList.mockResolvedValue([lt])
    api.typeUpdate.mockRejectedValue(conflict('只能有一種燈標記為太歲燈'))
    await render('/light-types', '/light-types', <LightTypesPage />)
    await click(buttonByText(m.container.querySelector('[data-desktop-only]')!, '編輯')!)
    await type(document.querySelector<HTMLInputElement>('#lt-name')!, '文昌光明燈')
    await click(buttonByText(dialog()!, '儲存')!)
    await flush(10)
    expect(api.typeUpdate).toHaveBeenCalled()
    expect(dialog()?.textContent).toContain('只能有一種燈標記為太歲燈')
    expect(document.querySelector<HTMLInputElement>('#lt-name')!.value).toBe('文昌光明燈')
  })
})
