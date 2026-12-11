// @vitest-environment jsdom
import { Suspense } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AppError from '../components/AppError'
import { flush, mount, type Mounted } from '../testing/dom'
import { isChunkLoadError, lazyPage, page } from './lazyPage'

const STALE = new TypeError('Failed to fetch dynamically imported module: http://x/assets/UsersPage-old.js')
let m: Mounted

beforeEach(() => {
  sessionStorage.clear()
  vi.spyOn(page, 'reload').mockImplementation(() => {})
  m = mount()
})
afterEach(() => { m.unmount(); vi.restoreAllMocks() })

async function renderLazy(load: () => Promise<{ default: () => React.ReactNode }>) {
  const Lazy = lazyPage(load)
  const router = createMemoryRouter([{ path: '*', element: <Suspense fallback={<p>載入中…</p>}><Lazy /></Suspense>, errorElement: <AppError /> }])
  await m.render(<RouterProvider router={router} />)
  await flush(10)
}

it('recognises stale chunk errors from Chromium, Safari and Firefox', () => {
  expect(isChunkLoadError(STALE)).toBe(true)
  expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
  expect(isChunkLoadError(new TypeError('error loading dynamically imported module: http://x/a.js'))).toBe(true)
  expect(isChunkLoadError(new Error('讀取失敗'))).toBe(false)
})

// 部署新版後，舊分頁點「使用者／稽核／匯入」：以前整頁變成 React Router 的英文錯誤頁，要自己重新整理
it('reloads once to pick up the new version instead of showing a crash page', async () => {
  await renderLazy(() => Promise.reject(STALE))
  expect(page.reload).toHaveBeenCalledTimes(1)
  expect(m.container.textContent).toContain('載入中…')
  expect(m.container.textContent).not.toContain('Unexpected Application Error')
})

it('shows a Chinese "please reload" screen when it still fails right after reloading', async () => {
  vi.spyOn(page, 'now').mockReturnValue(1_000_000)
  sessionStorage.setItem('temple.staleChunkReloadAt', String(1_000_000 - 3000))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await renderLazy(() => Promise.reject(STALE))
  expect(page.reload).not.toHaveBeenCalled()
  expect(m.container.textContent).toContain('系統已更新，請重新整理')
})

it('loads the page normally', async () => {
  await renderLazy(() => Promise.resolve({ default: () => <p>使用者頁</p> }))
  expect(m.container.textContent).toContain('使用者頁')
  expect(page.reload).not.toHaveBeenCalled()
})
