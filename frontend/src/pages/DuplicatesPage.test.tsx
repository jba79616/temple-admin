// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DuplicateGroup, DuplicatePerson } from '../api/types'
import { buttonByText, chooseOption, click, flush, mount, type, type Mounted } from '../testing/dom'
import DuplicatesPage from './DuplicatesPage'

const api = vi.hoisted(() => ({ groups: vi.fn(), dismiss: vi.fn(), undoDismiss: vi.fn(), get: vi.fn(), remove: vi.fn(), success: vi.fn() }))
vi.mock('../api', () => ({
  duplicates: { groups: api.groups, dismiss: api.dismiss, undoDismiss: api.undoDismiss },
  households: { get: api.get }, members: { remove: api.remove },
}))
vi.mock('sonner', () => ({ toast: { success: api.success } }))

const person = (id: number, name: string, extra: Partial<DuplicatePerson> = {}): DuplicatePerson => ({
  id, householdId: id * 10, householdNumber: id * 100, headName: name, name, gender: 'M', head: true, cityDistrict: '雲林縣元長鄉', address: `中正路${id}號`,
  phone: '', birthText: '甲子年 1月 1日 吉時 生', lanterns: [{ year: 2027, lanterns: [] }, { year: 2026, lanterns: id === 1 ? ['光明', '太歲'] : [] }], ...extra,
})
const LIKELY: DuplicateGroup = { key: 'k1', level: 'LIKELY', reasons: [{ kind: 'BIRTH', memberIds: [1, 2] }], people: [person(1, '王大'), person(2, '王大')] }
const POSSIBLE: DuplicateGroup = {
  key: 'k2', level: 'POSSIBLE', reasons: [{ kind: 'ADDRESS', memberIds: [3, 4] }],
  people: [person(3, '林二', { householdId: 30 }), person(4, '林二', { householdId: 30 }), person(5, '林二', { householdId: 30 })],
}

let m: Mounted
beforeEach(() => {
  m = mount()
  Element.prototype.scrollIntoView = vi.fn()
  api.groups.mockResolvedValue([LIKELY, POSSIBLE])
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render(path = '/registry/duplicates') {
  const router = createMemoryRouter([{ path: '/registry/duplicates', element: <DuplicatesPage /> }, { path: '*', element: <p>別頁</p> }], { initialEntries: [path] })
  await m.render(<RouterProvider router={router} />)
  return router
}
const cards = () => [...m.container.querySelectorAll<HTMLElement>('[data-duplicate-group]')]

describe('possible duplicates', () => {
  it('shows each group with its reason, households, addresses and lanterns by year', async () => {
    await render()
    expect(cards()).toHaveLength(2)
    const [a, b] = cards()
    expect(a.textContent).toContain('很可能')
    expect(a.textContent).toContain('不同戶')
    expect(a.textContent).toContain('姓名和生辰（年月日）相同')
    const first = [...a.querySelectorAll('tbody tr')][0]
    expect([...first.querySelectorAll('td')].map((td) => td.textContent).slice(0, 7))
      .toEqual(['100', '王大戶長', '王大', '雲林縣元長鄉中正路1號', '甲子年 1月 1日 吉時 生', '沒有', '光明、太歲'])
    expect(a.querySelector('a[href="/households/10"]')).not.toBeNull()
    expect(b.textContent).toContain('同一戶')
    // 三人裡只有兩位地址相同：寫出是哪幾戶
    expect(b.textContent).toContain('戶 300、400：姓名和地址相同')
  })

  it('filters by level and says when nothing is left', async () => {
    api.groups.mockResolvedValue([LIKELY])
    await render()
    await click(buttonByText(m.container, '可能（0）')!)
    expect(cards()).toHaveLength(0)
    expect(m.container.textContent).toContain('沒有疑似重複的人')
  })

  it('marks a group as not a duplicate and can undo it', async () => {
    api.dismiss.mockResolvedValue([1, 2])
    await render()
    api.groups.mockResolvedValue([POSSIBLE])
    await click(buttonByText(cards()[0], '不是重複')!)
    await flush()
    expect(api.dismiss).toHaveBeenCalledWith('k1')
    expect(cards()).toHaveLength(1)
    api.undoDismiss.mockResolvedValue(undefined)
    api.groups.mockResolvedValue([LIKELY, POSSIBLE])
    api.success.mock.calls[0][1].action.onClick()
    await flush()
    expect(api.undoDismiss).toHaveBeenCalledWith([1, 2])
    expect(cards()).toHaveLength(2)
  })

  it('reloads and explains when the group changed meanwhile', async () => {
    api.dismiss.mockRejectedValue(new Error('這一組的資料剛剛有變動，請重新整理後再看一次'))
    await render()
    await click(buttonByText(cards()[0], '不是重複')!)
    await flush()
    expect(m.container.textContent).toContain('剛剛有變動')
    expect(api.groups).toHaveBeenCalledTimes(2)
  })

  it('deletes a head with a reason and a new head, then stays on the list', async () => {
    api.get.mockResolvedValue({ id: 20, householdNumber: 200, members: [{ id: 2, householdId: 20, name: '王大', head: true }, { id: 9, householdId: 20, name: '王妻', head: false }] })
    api.remove.mockResolvedValue(undefined)
    const router = await render()
    await click(cards()[0].querySelector('[aria-label="刪除戶 200 的 王大"]')!)
    await flush()
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!
    expect(dialog.textContent).toContain('今年已安的燈也不會再印')
    await type(dialog.querySelector<HTMLInputElement>('#dr')!, '重複建檔')
    expect(buttonByText(dialog, '確認刪除')!.disabled).toBe(true)
    await chooseOption(dialog.querySelector<HTMLElement>('#nh')!, '王妻')
    api.groups.mockResolvedValue([POSSIBLE])
    await click(buttonByText(dialog, '確認刪除')!)
    await flush()
    expect(api.remove).toHaveBeenCalledWith(2, '重複建檔', 9)
    expect(document.querySelector('[role=dialog]')).toBeNull()
    expect(cards()).toHaveLength(1)
    expect(router.state.location.pathname).toBe('/registry/duplicates')
  })
})
