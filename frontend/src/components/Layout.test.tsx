// @vitest-environment jsdom
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUnsavedGuard } from '../lib/useUnsavedGuard'
import { click, flush, key, mount, type, type Mounted } from '../testing/dom'
import { ConfirmProvider } from './confirm'
import { TooltipProvider } from './ui/tooltip'
import Layout from './Layout'

const { search, config } = vi.hoisted(() => ({ search: vi.fn(), config: { templeName: '某某宮' } }))
vi.mock('../api', () => ({ households: { search } }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ me: { displayName: '櫃台', role: 'STAFF' }, logout: vi.fn() }) }))
vi.mock('../lib/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/config')>()),
  useConfig: () => ({ templeName: config.templeName, yearLabel: '民國 116 年', loadError: '', reload: vi.fn() }),
}))

function DirtyHousehold() {
  useUnsavedGuard(true)
  return <div id="dirty">戶 9 有沒存的勾選</div>
}

let m: Mounted
beforeEach(() => {
  m = mount()
  search.mockResolvedValue([{ id: 3, householdNumber: 103, headName: '王三', cityDistrict: '雲林縣元長鄉', address: '新庄3號', memberCount: 1, lanternCount: 0, phone: null, matchNote: null }])
})
afterEach(() => { m.unmount(); vi.restoreAllMocks(); config.templeName = '某某宮' })

async function render(path: string) {
  const router = createMemoryRouter([{
    element: <Layout />,
    children: [
      { path: '/', element: <input id="q" /> },
      { path: '/households/9', element: <DirtyHousehold /> },
      { path: '/households/:id', element: <div id="opened">換到別戶</div> },
      { path: '/registry', element: <div>戶籍</div> },
    ],
  }], { initialEntries: [path] })
  await m.render(<TooltipProvider><ConfirmProvider><RouterProvider router={router} /></ConfirmProvider></TooltipProvider>)
  return router
}

const headerSearch = () => m.container.querySelector<HTMLInputElement>('#hq')

describe('header household search', () => {
  it('is on every page except the counter search page, which has its own big box', async () => {
    await render('/registry')
    expect(headerSearch()).not.toBeNull()
    m.unmount()
    m = mount()
    await render('/')
    expect(headerSearch()).toBeNull()
  })

  it('"/" jumps into the header search box from any page', async () => {
    await render('/registry')
    // jsdom 沒有版面，offsetParent 永遠是 null；假裝頁首搜尋框看得到（手機版頁首藏起來時才回櫃台）
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent')!
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return document.body } })
    try {
      await key(document.body, '/')
      expect(document.activeElement).toBe(headerSearch())
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetParent', original)
    }
  })

  it('switching households from the header still asks before throwing away unsaved ticks', async () => {
    const router = await render('/households/9')
    const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]')
    const answer = (text: string) => click([...dialog()!.querySelectorAll('button')].find((b) => b.textContent === text)!)
    headerSearch()!.focus()
    await type(headerSearch()!, '新庄')
    await flush(200)
    await key(headerSearch()!, 'Enter')
    await flush()
    expect(dialog()!.textContent).toContain('有尚未存檔的變更，離開會遺失。確定要離開？')
    await answer('留在這頁')
    await flush()
    expect(router.state.location.pathname).toBe('/households/9')

    headerSearch()!.focus()
    await type(headerSearch()!, '新庄3')
    await flush(200)
    await key(headerSearch()!, 'Enter')
    await flush()
    await answer('離開')
    await flush()
    expect(router.state.location.pathname).toBe('/households/3')
  })
})

describe('system name', () => {
  const header = () => m.container.querySelector('[data-sidebar="header"]')!.textContent

  it('shows the temple name with 祈安錄 under it, and puts both in the tab title', async () => {
    await render('/registry')
    expect(header()).toContain('某某宮')
    expect(header()).toContain('祈安錄 · 民國 116 年')
    expect(document.title).toBe('祈安錄｜某某宮')
  })

  it('without a temple name shows 祈安錄 once instead of 祈安錄 / 祈安錄 · 年份', async () => {
    config.templeName = ''
    await render('/registry')
    expect(header()).toBe('祈安錄民國 116 年')
    expect(document.title).toBe('祈安錄')
  })
})
