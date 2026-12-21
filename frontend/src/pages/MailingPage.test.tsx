// @vitest-environment jsdom
import { act, Profiler } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { MailingView } from '../api/types'
import { ConfirmProvider } from '../components/confirm'
import { buttonByText, click, flush, mount, type, type Mounted } from '../testing/dom'
import MailingPage from './MailingPage'

const { list } = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('../api', () => ({ mailing: { list } }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ me: { role: 'ADMIN' } }) }))
vi.mock('../lib/config', () => ({ useConfig: () => ({ currentYear: 2027, yearLabel: '民國 116 年 丁未' }) }))
const { toastFn } = vi.hoisted(() => ({ toastFn: vi.fn() }))
vi.mock('sonner', () => ({ toast: Object.assign(toastFn, { success: vi.fn(), error: vi.fn() }) }))

const row = (id: number, name: string): MailingView => ({
  id, householdId: null, householdNumber: null, headName: null, recipientName: name, name, zip: '638', city: '雲林縣', district: '麥寮鄉',
  address: `中正路${id}號`, active: true, overseas: false, version: 0, source: null, note: null,
})

let m: Mounted
let commits = 0

beforeEach(() => {
  commits = 0
  list.mockResolvedValue([...Array.from({ length: 60 }, (_, i) => row(i + 1, `王${i + 1}`)), row(61, 'Lin A'), row(62, '張登賀')])
  m = mount()
})
afterEach(() => { m.unmount(); vi.resetAllMocks(); localStorage.clear() })

async function render() {
  await m.render(
    <MemoryRouter><ConfirmProvider>
      <Profiler id="mailing" onRender={() => { commits++ }}><MailingPage /></Profiler>
    </ConfirmProvider></MemoryRouter>,
  )
  await flush(20)
}

const total = () => m.container.textContent?.match(/共 (\d+) 筆/)?.[1]
const search = () => m.container.querySelector<HTMLInputElement>('input[aria-label="搜尋帖子名單"]')!

// 以前每次 render 都把新切的陣列交給 TanStack Table，表格以為資料變了就排一個「重設頁碼」的 setState，
// 又觸發 render：閒著時不停重繪，打字（離散事件、同步更新）時變成卡死整頁的微任務迴圈。
it('stays idle after loading instead of re-rendering forever', async () => {
  await render()
  expect(total()).toBe('62')
  commits = 0
  await flush(100)
  expect(commits).toBe(0)
})

it('filters by name, Chinese or English, without a render loop', async () => {
  await render()
  await type(search(), '張')
  await flush(20)
  expect(total()).toBe('1')
  expect(m.container.textContent).toContain('張登賀')
  await type(search(), 'Lin')
  await flush(20)
  expect(total()).toBe('1')
  commits = 0
  await flush(100)
  expect(commits).toBe(0)
  await type(search(), '')
  await flush(20)
  expect(total()).toBe('62')
})

const count = () => m.container.querySelector('[data-label-mark-count]')?.textContent

it('marks a misprinted label from the list into the same localStorage as the labels page', async () => {
  localStorage.setItem('labels.reprint.2027', JSON.stringify([10]))
  await render()
  expect(count()).toBe('已標記 1 張')
  const check = (id: number) => m.container.querySelector(`[data-desktop-only] [data-label-mark-check="${id}"]`)!
  expect(check(10).getAttribute('aria-checked')).toBe('true')
  expect(m.container.querySelector('[data-label-position]')).toBeNull()
  await type(search(), '王20')
  await flush(20)
  await click(check(20))
  expect(JSON.parse(localStorage.getItem('labels.reprint.2027')!)).toEqual([10, 20])
  expect(count()).toBe('已標記 2 張')

  // 只看已標記的
  await type(search(), '')
  await click(m.container.querySelector('[data-filter-marked]')!)
  await flush(20)
  expect(total()).toBe('2')
})

it('clears every mark without asking and can undo from the toast', async () => {
  localStorage.setItem('labels.reprint.2027', JSON.stringify([5, 9]))
  await render()
  await click(buttonByText(m.container, '全部清除')!)
  expect(localStorage.getItem('labels.reprint.2027')).toBeNull()
  expect(count()).toBe('已標記 0 張')
  const undo = toastFn.mock.calls[0][1].action.onClick
  await act(async () => undo())
  expect(count()).toBe('已標記 2 張')
  expect(JSON.parse(localStorage.getItem('labels.reprint.2027')!)).toEqual([5, 9])
})

it('follows marks made in another tab', async () => {
  await render()
  localStorage.setItem('labels.reprint.2027', JSON.stringify([1, 2, 61]))
  window.dispatchEvent(new StorageEvent('storage', { key: 'labels.reprint.2027' }))
  await flush(20)
  expect(count()).toBe('已標記 3 張')
})
