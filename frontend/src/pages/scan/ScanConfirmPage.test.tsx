// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoxResult, DraftDetail, HouseholdDetail, LightType, MemberView } from '../../api/types'
import { TooltipProvider } from '../../components/ui/tooltip'
import { flush, key, mount, type, type Mounted } from '../../testing/dom'
import ScanConfirmPage from './ScanConfirmPage'

const api = vi.hoisted(() => ({ draft: vi.fn(), get: vi.fn(), types: vi.fn(), confirm: vi.fn(), skip: vi.fn() }))
vi.mock('../../api', () => ({
  households: { get: api.get },
  lightTypes: { list: api.types },
  scan: { draft: api.draft, confirm: api.confirm, skip: api.skip, imageUrl: (id: number) => `/img/${id}` },
}))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn() }) }))

const lt = (id: number, name: string): LightType =>
  ({ id, category: 'GENERAL', name, shortName: name.slice(0, 2), price: 300, taisui: false, sortOrder: id, active: true, legacyCode: null })
const member = (id: number, name: string, head = false) =>
  ({ id, householdId: 1, name, head, gender: 'M', sortOrder: id, birthText: '吉', zodiac: null, taisui: null, birthMonthIsLeap: false, deleted: false }) as MemberView
const rect = { x: 6, y: 50, w: 8, h: 7.7 }
const b = (lightTypeId: number, state: BoxResult['state'], reason: string | null = null): BoxResult => ({ lightTypeId, state, reason, dark: 0.2, rect })

function draft(id: number, extra: Partial<DraftDetail> = {}): DraftDetail {
  return {
    summary: { id, householdId: 1, householdNumber: 7, headName: '王大', year: 2027, status: 'PENDING', orderId: null, pages: 1, pageTotal: 1, missingPages: [],
      duplicatePages: 0, manual: false, checked: 1, uncertain: 1, newRowsWithInk: 1, baguaWritten: 0, warnings: ['這戶民國 116 年已經開過單'] },
    batchId: 3, formDate: '2027-01-05', existingOrders: [], prevId: 40, nextId: 42, position: 2, total: 3,
    pages: [{ pageId: 9, pageIndex: 1, pageNo: 1, pageTotal: 1, kind: 'GENERAL', aligned: true, manual: false, duplicate: false, hasImage: true, rows: [
      { memberId: 11, newSlot: null, boxes: [b(1, 'CHECKED'), b(2, 'EMPTY'), b(3, 'EMPTY')], ink: null, area: null },
      { memberId: 12, newSlot: null, boxes: [b(1, 'EMPTY'), b(2, 'UNCERTAIN', 'cross'), b(3, 'EMPTY')], ink: null, area: null },
      { memberId: null, newSlot: 1, boxes: [b(1, 'CHECKED'), b(2, 'EMPTY'), b(3, 'EMPTY')], ink: true, area: { x: 5, y: 80, w: 157, h: 10 } },
    ] }],
    ...extra,
  }
}

const DETAIL = { id: 1, householdNumber: 7, year: 2027, members: [member(11, '王大', true), member(12, '王二')], records: [], deletedMembers: [] } as unknown as HouseholdDetail

let m: Mounted
let router: ReturnType<typeof createMemoryRouter>
beforeEach(() => {
  api.draft.mockImplementation((id: number) => Promise.resolve(draft(id)))
  api.get.mockResolvedValue(DETAIL)
  api.types.mockResolvedValue([lt(1, '光明燈'), lt(2, '文昌燈'), lt(3, '太歲燈')])
  m = mount()
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render() {
  router = createMemoryRouter([
    { path: '/scan/drafts/:draftId', element: <ScanConfirmPage /> },
    { path: '/scan/:batchId', element: <div>batch page</div> },
  ], { initialEntries: ['/scan/drafts/41'] })
  await m.render(<TooltipProvider><RouterProvider router={router} /></TooltipProvider>)
  await flush(10)
}

const chip = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const enter = () => key(document.activeElement ?? document.body, 'Enter')

describe('scan confirm screen', () => {
  it('starts from the form: ticked boxes are new, the unsure one is flagged, and the household warnings show', async () => {
    await render()
    expect(chip('王大 光明燈').dataset.status).toBe('add')
    expect(chip('王二 文昌燈').dataset.status).toBe('none')
    expect(chip('王二 文昌燈').hasAttribute('data-flag')).toBe(true)
    expect(document.body.textContent).toContain('已經開過單')
    expect(document.activeElement).toBe(chip('王大 光明燈'))
    expect(document.querySelector('[data-mark=UNCERTAIN]')).not.toBeNull()
  })

  it('Enter first points at the unsure box and the unwritten new member, the second Enter saves and opens the next household', async () => {
    api.confirm.mockResolvedValue({ draftId: 41, orderId: 900, totalDue: 600, newMemberIds: [77] })
    await render()
    await enter()
    expect(api.confirm).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(chip('王二 文昌燈'))
    expect(document.body.textContent).toContain('還有 1 格不確定')
    // 看過圖：打叉的確實要，空白鍵（按鈕 click）勾上；新成員照手寫打
    chip('王二 文昌燈').click()
    await flush()
    await type(document.querySelector<HTMLInputElement>('input[aria-label="新成員第 1 列姓名"]')!, '王小妹')
    await type(document.querySelector<HTMLInputElement>('input[aria-label="生年（干支或民國年）"]')!, '乙巳')
    await enter()
    await flush(10)
    expect(api.confirm).toHaveBeenCalledTimes(1)
    const [id, req] = api.confirm.mock.calls[0]
    expect(id).toBe(41)
    expect(req.registeredOn).toBe('2027-01-05')
    expect(req.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ memberId: 11, lightTypeId: 1, action: 'ADD' }), expect.objectContaining({ memberId: 12, lightTypeId: 2, action: 'ADD' })]))
    expect(req.items).toHaveLength(2)
    expect(req.newMembers).toEqual([expect.objectContaining({ name: '王小妹', birthGanzhi: '乙巳', lightTypeIds: [1] })])
    expect(router.state.location.pathname).toBe('/scan/drafts/42')
  })

  it('Enter in the bagua number box applies the numbers and goes down the members instead of saving', async () => {
    api.types.mockResolvedValue([lt(1, '光明燈'), lt(2, '文昌燈'), lt(3, '太歲燈'), { ...lt(9, '制劍鋒'), category: 'BAGUA', legacyCode: '06' }])
    await render()
    await key(document.activeElement!, 'n')
    const box = document.activeElement as HTMLInputElement
    expect(box.getAttribute('aria-label')).toBe('王大 八卦斗編號')
    await type(box, '6')
    await enter()
    expect(chip('王大 八卦斗').textContent).toBe('1 型')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('王二 八卦斗編號')
    await enter() // 空的：跳過，最後一位回到「八卦」格
    expect(document.activeElement).toBe(chip('王二 八卦斗'))
    expect(document.body.textContent).not.toContain('還有 1 格不確定')
    await enter() // 這時才是存檔（先提醒不確定的格子）
    expect(document.body.textContent).toContain('還有 1 格不確定')
  })

  it('→ and ← move between households and S skips without saving', async () => {
    api.skip.mockResolvedValue({})
    await render()
    await key(document.body, 'ArrowRight')
    expect(router.state.location.pathname).toBe('/scan/drafts/42')
    await flush(10)
    await key(document.body, 'ArrowLeft')
    expect(router.state.location.pathname).toBe('/scan/drafts/40')
    await flush(10)
    await key(document.body, 's')
    await flush(10)
    expect(api.skip).toHaveBeenCalledWith(40)
    expect(api.confirm).not.toHaveBeenCalled()
  })

  it('does not save while typing Chinese with an input method', async () => {
    await render()
    const name = document.querySelector<HTMLInputElement>('input[aria-label="新成員第 1 列姓名"]')!
    name.focus()
    await key(name, 'Enter', { isComposing: true })
    await key(name, 'Enter', { keyCode: 229 } as KeyboardEventInit)
    expect(api.confirm).not.toHaveBeenCalled()
    expect(document.body.textContent).not.toContain('還有 1 格不確定')
  })
})
