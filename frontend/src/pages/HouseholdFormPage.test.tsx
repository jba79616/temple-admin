// @vitest-environment jsdom
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buttonByText, click, focus, key, mount, tabStops, type, type Mounted } from '../testing/dom'
import HouseholdFormPage from './HouseholdFormPage'

const { create } = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('../api', () => ({ households: { create, get: vi.fn(), update: vi.fn() } }))

let m: Mounted
beforeEach(() => {
  m = mount()
  Element.prototype.scrollIntoView = vi.fn()
  create.mockResolvedValue({ id: 77 })
})
afterEach(() => { m.unmount(); vi.resetAllMocks() })

async function render() {
  await m.render(
    <MemoryRouter initialEntries={['/households/new']}>
      <Routes>
        <Route path="/households/new" element={<HouseholdFormPage />} />
        <Route path="/households/:id" element={<div id="household-page">戶頁</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

const byId = <T extends HTMLElement = HTMLInputElement>(id: string) => m.container.querySelector<T>(`#${id}`)!
const describeStop = (el: HTMLElement) => el.id || (el as HTMLInputElement).name || el.textContent?.trim() || el.tagName

describe('new household form', () => {
  it('lets one person be typed with Tab only: the 吉 and earthly-branch buttons are skipped', async () => {
    await render()
    const firstMember = m.container.querySelector<HTMLElement>('[aria-label="第 1 位成員"]')!
    expect(tabStops(firstMember).map(describeStop)).toEqual(['p0-name', 'p0-gender', 'p0-gz', 'p0-mo', 'p0-dy', 'p0-hr', 'p0-region', 'p0-addr', 'p0-phone'])
    // 吉按鈕與地支按鈕還在，滑鼠照樣能按
    const hourButtons = [...firstMember.querySelectorAll<HTMLButtonElement>('[aria-label="點選時辰"] button')]
    expect(hourButtons).toHaveLength(13)
    expect(hourButtons.every((b) => b.tabIndex === -1)).toBe(true)
    expect([...firstMember.querySelectorAll('button')].filter((b) => b.textContent === '吉').length).toBe(4)
    await click(hourButtons[2])
    expect(byId('p0-hr').value).toBe('寅')

    // 戶資料：縣市鄉鎮市區後面直接是地址
    const householdCard = m.container.querySelector('[data-slot="card"]')!
    expect(tabStops(householdCard).map(describeStop)).toEqual(['h-region', 'h-addr', 'h-phone', 'h-contact', 'h-notes', 'h-douhead'])
  })

  it('adds the next member in the same form, puts the cursor on the new name, and saves the whole household at once', async () => {
    await render()
    await type(byId('p0-name'), '王大明')
    await focus(byId('p0-gz'))
    await type(byId('p0-gz'), '甲')
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.slice(0, 2))).toEqual(['甲子', '甲戌', '甲申', '甲午', '甲辰', '甲寅'])
    await key(byId('p0-gz'), 'Enter')
    expect(document.activeElement?.id).toBe('p0-mo')
    await focus(byId('p0-hr'))
    await type(byId('p0-hr'), '5')
    expect(m.container.textContent).toContain('卯時（5–7 點）')
    await key(byId('p0-hr'), 'Tab')

    await click(buttonByText(m.container, '新增下一位成員')!)
    expect(document.activeElement?.id).toBe('p1-name')
    await type(byId('p1-name'), '王二')
    // 第二位住別處：地區打字選，Enter 後游標到地址
    await focus(byId('p1-region'))
    await type(byId('p1-region'), '元長')
    await key(byId('p1-region'), 'Enter')
    expect(document.activeElement?.id).toBe('p1-addr')
    await type(byId('p1-addr'), '新吉村新庄88號')

    // 多按一次留下的空白成員不擋存檔，也不會送出
    await click(buttonByText(m.container, '新增下一位成員')!)
    expect(document.activeElement?.id).toBe('p2-name')
    expect(buttonByText(m.container, '建立戶')!.textContent).toBe('建立戶（2 人）')

    await click(buttonByText(m.container, '建立戶')!)
    expect(create).toHaveBeenCalledTimes(1)
    const input = create.mock.calls[0][0]
    expect(input.head).toMatchObject({ name: '王大明', birthGanzhi: '甲子', birthHourBranch: '卯' })
    expect(input.others).toHaveLength(1)
    expect(input.others[0]).toMatchObject({ name: '王二', city: '雲林縣', district: '元長鄉', address: '新吉村新庄88號' })
    expect(byId('household-page').textContent).toBe('戶頁')
  })

  it('blocks saving when a filled-in member has no name, and members can be removed', async () => {
    await render()
    await type(byId('p0-name'), '王大明')
    await click(buttonByText(m.container, '新增下一位成員')!)
    await type(byId('p1-phone'), '0911')
    expect(buttonByText(m.container, '建立戶')!.disabled).toBe(true)
    expect(m.container.textContent).toContain('第 2 位成員還沒填姓名')

    await click(buttonByText(m.container, '移除這位')!)
    expect(m.container.querySelector('#p1-name')).toBeNull()
    expect(buttonByText(m.container, '建立戶')!.disabled).toBe(false)
  })

  it('saves with Ctrl+Enter', async () => {
    await render()
    await type(byId('p0-name'), '王大明')
    await key(document.body, 'Enter', { ctrlKey: true })
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ head: expect.objectContaining({ name: '王大明' }), others: [] }))
  })
})
