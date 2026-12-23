// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdDetail, LightType, MemberView, OrderView } from '../api/types'
import { ConfirmProvider } from '../components/confirm'
import { TooltipProvider } from '../components/ui/tooltip'
import { buttonByText, click, flush, key, mount, type, type Mounted } from '../testing/dom'
import HouseholdPage from './HouseholdPage'

const api = vi.hoisted(() => ({
  lastYear: vi.fn(),
  get: vi.fn(), types: vi.fn(), byHousehold: vi.fn(), create: vi.fn(), status: vi.fn(), mailing: vi.fn(), search: vi.fn(),
  deletePreview: vi.fn(), remove: vi.fn(), restore: vi.fn(),
}))
vi.mock('../api', () => ({
  households: { get: api.get, search: api.search, addMember: vi.fn(), lastYear: api.lastYear, deletePreview: api.deletePreview, remove: api.remove, restore: api.restore },
  lightTypes: { list: api.types },
  orders: { byHousehold: api.byHousehold, create: api.create },
  closings: { status: api.status },
  mailing: { byHousehold: api.mailing },
  members: { setHead: vi.fn(), restore: vi.fn() },
}))
const auth = vi.hoisted(() => ({ role: 'ADMIN' }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ me: { role: auth.role, displayName: '櫃台甲' } }) }))

const lt = (id: number, name: string, price: number): LightType =>
  ({ id, category: 'GENERAL', name, shortName: name.slice(0, 2), price, taisui: false, sortOrder: id, active: true, legacyCode: null })
const member = (id: number, name: string, head = false) =>
  ({ id, householdId: 1, name, head, gender: 'M', sortOrder: id, birthText: '吉', zodiac: null, taisui: null, birthMonthIsLeap: false, deleted: false }) as MemberView
const DETAIL = {
  id: 1, householdNumber: 7, city: '雲林縣', district: '元長鄉', address: '中正路1號', phone: null, contactNote: null, notes: null, douHeadName: null, year: 2026,
  members: [member(11, '王大', true), member(12, '王二')], records: [], deletedMembers: [], headName: '王大', deletedAt: null, deleteReason: null,
} as HouseholdDetail
const ORDER = { id: 501, totalDue: 300, paid: 300, items: [], payments: [{ amount: 300 }] } as unknown as OrderView

let m: Mounted
beforeEach(() => {
  auth.role = 'ADMIN'
  window.scrollTo = () => {}
  api.get.mockResolvedValue(DETAIL)
  api.lastYear.mockResolvedValue({ year: 2025, records: [] })
  api.types.mockResolvedValue([lt(1, '光明燈', 300), lt(2, '文昌燈', 400)])
  api.byHousehold.mockResolvedValue([])
  api.status.mockResolvedValue({ closed: false })
  api.mailing.mockResolvedValue([])
  api.search.mockResolvedValue([])
  m = mount()
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render() {
  const router = createMemoryRouter([{ path: '/households/:id', element: <HouseholdPage /> }], { initialEntries: ['/households/1'] })
  await m.render(<TooltipProvider><ConfirmProvider><RouterProvider router={router} /></ConfirmProvider></TooltipProvider>)
  await flush(10)
}

const chip = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const dialog = () => document.querySelector<HTMLElement>('[role=dialog]')
const ctrlEnter = (el: Element = document.activeElement ?? document.body) => key(el, 'Enter', { ctrlKey: true })
const saveButtons = () => [...document.querySelectorAll<HTMLButtonElement>('button')].filter((b) => b.textContent === '存檔並收款')
const sentItems = () => api.create.mock.calls[0][0].items

describe('household save', () => {
  it('opens the confirm dialog with the due, and Ctrl+Enter twice saves once', async () => {
    api.create.mockResolvedValue(ORDER)
    await render()
    await click(chip('王二 光明燈'))
    await ctrlEnter()
    expect(dialog()?.textContent).toContain('確認收款 NT$ 300 並存檔？')
    expect(document.activeElement?.id).toBe('confirm-save')
    await ctrlEnter()
    await ctrlEnter()
    await flush(10)
    expect(api.create).toHaveBeenCalledTimes(1)
    expect(sentItems()).toEqual([expect.objectContaining({ memberId: 12, lightTypeId: 1 })])
    expect(document.body.textContent).toContain('已存檔並收款：單號 #501')
  })

  it('closes the dialog and shows the server error on the page when saving fails', async () => {
    api.create.mockRejectedValue(new Error('今天已經日結'))
    await render()
    await click(chip('王二 光明燈'))
    await click(saveButtons()[0])
    await click(document.getElementById('confirm-save')!)
    await flush(10)
    expect(dialog()).toBeNull()
    expect(document.body.textContent).toContain('今天已經日結')
    expect(saveButtons()[0].disabled).toBe(false)
  })

  // N5：存好到重新載入完成之間，按鈕要停用，不能開出上一張單內容的確認框
  it('keeps the save buttons disabled until the household has reloaded after saving', async () => {
    api.create.mockResolvedValue(ORDER)
    let reloaded: (d: HouseholdDetail) => void = () => {}
    await render()
    await click(chip('王二 光明燈'))
    api.get.mockImplementationOnce(() => new Promise((r) => { reloaded = r }))
    await click(saveButtons()[0])
    await click(document.getElementById('confirm-save')!)
    await flush(10)
    expect(dialog()).toBeNull()
    expect(saveButtons().every((b) => b.disabled)).toBe(true)
    await ctrlEnter()
    expect(dialog()).toBeNull()
    reloaded({ ...DETAIL, records: [{ memberId: 12, lightTypeId: 1, unitPrice: 300 }] })
    await flush(10)
    expect(chip('王二 光明燈').dataset.status).toBe('existing')
  })
})

describe('price override dialog (ADMIN)', () => {
  async function openOverride() {
    await render()
    await click(chip('王二 光明燈'))
    await click(document.querySelector('button[aria-label="改價 王二 光明燈"]')!)
    expect(dialog()?.textContent).toContain('改單價')
    await type(document.querySelector<HTMLInputElement>('#ov-price')!, '100')
  }

  // S1：以前 Ctrl+Enter 會跳到收款確認框，改價框被關掉、改價丟掉，再按 Enter 就用原價收款
  it('Ctrl+Enter inside the dialog applies the price instead of jumping to the payment confirm', async () => {
    await openOverride()
    await ctrlEnter(document.querySelector('#ov-price')!)
    await flush(10)
    expect(dialog()).toBeNull()
    expect(document.querySelector('[data-testid=due]')!.textContent).toBe('NT$ 100')
    expect(document.body.textContent).toContain('改價：同年取消後再加回')
  })

  it('saves with the overridden price', async () => {
    api.create.mockResolvedValue(ORDER)
    await openOverride()
    await click(buttonByText(dialog()!, '改價')!)
    await ctrlEnter()
    expect(dialog()?.textContent).toContain('確認收款 NT$ 100 並存檔？')
    await ctrlEnter()
    await flush(10)
    expect(sentItems()).toEqual([expect.objectContaining({ memberId: 12, lightTypeId: 1, unitPrice: 100, overrideReason: '同年取消後再加回' })])
  })

  it('is not offered to staff', async () => {
    auth.role = 'STAFF'
    await render()
    await click(chip('王二 光明燈'))
    expect(document.querySelector('button[aria-label="改價 王二 光明燈"]')).toBeNull()
  })
})

describe('deleting the whole household', () => {
  const alertDialog = () => document.querySelector<HTMLElement>('[role=alertdialog]')
  const DELETED = {
    ...DETAIL, members: [], deletedAt: '2026-12-23T10:00:00+08:00', deleteReason: '重複建檔',
    deletedMembers: [
      { id: 11, name: '王大', gender: 'M', birthText: '吉', deletedAt: '2026-12-23T10:00:00+08:00', deleteReason: '重複建檔', withHousehold: true },
      { id: 13, name: '王早', gender: 'M', birthText: '吉', deletedAt: '2025-01-01T10:00:00+08:00', deleteReason: '往生', withHousehold: false },
    ],
  } as HouseholdDetail

  async function openDialog() {
    await render()
    await click(buttonByText(m.container, '刪除整戶')!)
    await flush(10)
  }

  it('warns about lanterns and payments, requires a reason, then shows the deleted household with a restore button', async () => {
    api.deletePreview.mockResolvedValue({ memberCount: 2, years: [{ year: 2026, lanterns: 3, payments: 2, amount: 900 }] })
    api.remove.mockResolvedValue(undefined)
    await openDialog()
    expect(alertDialog()!.textContent).toContain('民國 115 年：安燈 3 盞、收款 2 筆（NT$ 900）')
    const confirm = buttonByText(alertDialog()!, '刪除整戶')!
    expect(confirm.disabled).toBe(true)
    await type(document.querySelector<HTMLInputElement>('#household-delete-reason')!, ' 重複建檔 ')
    expect(confirm.disabled).toBe(false)

    api.get.mockResolvedValue(DELETED)
    await click(confirm)
    await flush(10)
    expect(api.remove).toHaveBeenCalledWith(1, '重複建檔')
    expect(alertDialog()).toBeNull()
    expect(m.container.textContent).toContain('這一戶已刪除')
    expect(m.container.textContent).toContain('另有 1 位在整戶刪除前就個別刪除了')
    expect(saveButtons()).toHaveLength(0)

    api.get.mockResolvedValue(DETAIL)
    api.restore.mockResolvedValue(DETAIL)
    await click(buttonByText(m.container, '復原整戶（1 人）')!)
    await flush(10)
    expect(api.restore).toHaveBeenCalledWith(1)
    expect(chip('王二 光明燈')).not.toBeNull()
  })

  it('shows no warning without lanterns or payments, and keeps the dialog open with the error when deleting fails', async () => {
    api.deletePreview.mockResolvedValue({ memberCount: 2, years: [] })
    api.remove.mockRejectedValue(new Error('第 7 戶已刪除'))
    await openDialog()
    expect(alertDialog()!.textContent).not.toContain('已經有安燈或收款')
    await type(document.querySelector<HTMLInputElement>('#household-delete-reason')!, '搬走')
    await click(buttonByText(alertDialog()!, '刪除整戶')!)
    await flush(10)
    expect(alertDialog()!.textContent).toContain('第 7 戶已刪除')
  })

  it('cannot confirm until the warning has loaded', async () => {
    api.deletePreview.mockRejectedValue(new Error('連線失敗'))
    await openDialog()
    await type(document.querySelector<HTMLInputElement>('#household-delete-reason')!, '搬走')
    expect(buttonByText(alertDialog()!, '刪除整戶')!.disabled).toBe(true)
    expect(alertDialog()!.textContent).toContain('連線失敗')
  })
})
