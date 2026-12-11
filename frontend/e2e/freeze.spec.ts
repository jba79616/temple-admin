import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers'

/**
 * 冒煙：每一頁打開、每個搜尋框打字、每個表格換頁，每一步之後頁面都要在 2 秒內回應。
 * 帖子名單曾經一打字或換頁就進入無限重新渲染，整個分頁卡死，要重新整理才恢復。
 */
async function responsive(page: Page, step: string) {
  const answered = await Promise.race([
    page.evaluate(() => new Promise<boolean>((r) => requestAnimationFrame(() => r(true)))),
    new Promise<boolean>((r) => setTimeout(() => r(false), 2000)),
  ])
  expect(answered, `${step}：頁面 2 秒內沒有回應（卡住）`).toBe(true)
  const body = await page.evaluate(() => ({ pe: document.body.style.pointerEvents, modal: document.querySelectorAll('[role=dialog],[role=alertdialog]').length }))
  if (body.modal === 0) expect(body.pe, `${step}：沒有對話框，畫面卻點不動`).not.toBe('none')
}

/** 閒著的時候不能一直重繪（DOM 一直變）。 */
async function idle(page: Page, step: string) {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(300)
  const mutations = await page.evaluate(() => new Promise<number>((r) => {
    let n = 0
    const o = new MutationObserver((ms) => { n += ms.length })
    o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
    setTimeout(() => { o.disconnect(); r(n) }, 1000)
  }))
  expect(mutations, `${step}：閒著時 1 秒內畫面變動 ${mutations} 次（不停重新渲染）`).toBeLessThan(50)
}

test.beforeEach(async ({ page }) => { await login(page) })

test('every page opens and stays idle without re-rendering', async ({ page }) => {
  for (const path of ['/', '/registry', '/registry?view=households', '/closing', '/print', '/mailing', '/light-types', '/settings', '/users', '/audit', '/import', '/households/1439', '/households/new']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await responsive(page, `打開 ${path}`)
    await idle(page, `打開 ${path}`)
  }
})

test('typing in every search box and paging every table keeps the page responsive', async ({ page }) => {
  // 帖子名單：搜尋、清空、換頁、每頁筆數、篩選
  await page.goto('/mailing')
  await expect(page.getByText(/共 \d+ 筆/).first()).toBeVisible()
  const mailing = page.getByRole('searchbox', { name: '搜尋帖子名單' })
  for (const text of ['a', '張', '中正路']) {
    await mailing.fill('')
    await mailing.pressSequentially(text, { delay: 30 })
    await responsive(page, `帖子名單打「${text}」`)
  }
  await mailing.fill('')
  await responsive(page, '帖子名單清空')
  await page.getByRole('button', { name: '下一頁' }).first().click()
  await expect(page.getByText(/第 2 \//).first()).toBeVisible()
  await responsive(page, '帖子名單換頁')
  await page.getByRole('combobox', { name: '每頁筆數' }).click()
  await page.getByRole('option', { name: '每頁 50 筆' }).click()
  await responsive(page, '帖子名單每頁 50 筆')
  await page.getByRole('radio', { name: '暫停' }).click()
  await page.getByRole('radio', { name: '全部' }).click()
  await responsive(page, '帖子名單篩選')
  await page.getByRole('textbox', { name: '跳到第幾頁' }).first().fill('3')
  await page.getByRole('textbox', { name: '跳到第幾頁' }).first().press('Enter')
  await expect(page.getByText(/第 3 \/ 共 \d+ 頁/).first()).toBeVisible()
  await responsive(page, '帖子名單跳到第 3 頁')
  await page.getByRole('button', { name: '最後一頁' }).first().click()
  await responsive(page, '帖子名單最後一頁')
  await idle(page, '帖子名單操作後')

  // 戶籍：搜尋、換頁、切換檢視
  await page.goto('/registry')
  await expect(page.getByText(/共 \d+ 筆/).first()).toBeVisible()
  await page.getByRole('button', { name: '下一頁' }).first().click()
  await page.waitForURL(/page=1/)
  await responsive(page, '戶籍換頁')
  // 跳頁：超出範圍夾到最後一頁，網址帶頁碼，重新整理後還在同一頁
  const jump = page.getByRole('textbox', { name: '跳到第幾頁' }).first()
  await jump.fill('9999')
  await jump.press('Enter')
  await page.waitForURL(/page=(\d+)/)
  const lastPage = Number(new URL(page.url()).searchParams.get('page'))
  expect(lastPage).toBeGreaterThan(1)
  await expect(page.getByText(new RegExp(`第 ${lastPage + 1} / 共 ${lastPage + 1} 頁`)).first()).toBeVisible()
  await page.reload()
  await expect(page.getByText(new RegExp(`第 ${lastPage + 1} / 共 ${lastPage + 1} 頁`)).first()).toBeVisible()
  await page.getByRole('button', { name: '第一頁' }).first().click()
  await page.waitForURL(/page=0/)
  await responsive(page, '戶籍跳頁')
  await page.locator('#registry-q').pressSequentially('張', { delay: 30 })
  await page.waitForURL(/q=/)
  await responsive(page, '戶籍搜尋')
  await page.getByRole('radio', { name: /戶（/ }).click()
  await responsive(page, '戶籍切換成戶')
  await idle(page, '戶籍操作後')

  // 頁首找戶、櫃台搜尋
  await page.locator('#hq').pressSequentially('黃', { delay: 30 })
  await expect(page.getByRole('option').first()).toBeVisible()
  await responsive(page, '頁首找戶')
  await page.goto('/')
  await page.locator('#q').pressSequentially('林', { delay: 30 })
  await responsive(page, '櫃台搜尋')

  // 稽核篩選
  await page.goto('/audit')
  await page.waitForLoadState('networkidle')
  await idle(page, '稽核')
})

test('an old tab reloads instead of crashing when a page chunk is gone after a deploy', async ({ page }) => {
  await page.goto('/')
  let served404 = false
  // 部署新版後舊檔名 404：只攔第一次，重新整理後拿到的是「新版」
  await page.route(/\/assets\/UsersPage-[^/]+\.js$/, async (route) => {
    if (served404) return route.continue()
    served404 = true
    await route.fulfill({ status: 404, body: '' })
  })
  await page.getByRole('link', { name: '使用者' }).click()
  await expect(page.getByRole('heading', { name: '使用者' })).toBeVisible()
  expect(served404).toBe(true)
  await expect(page.getByText('Unexpected Application Error')).toHaveCount(0)
})
