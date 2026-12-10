import { expect, test } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

test('counter: search a household, light lanterns with the keyboard, confirm the payment and jump to the next household @mobile @iphone', async ({ page, isMobile }) => {
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `冒煙${stamp}`)
  const other = await createHousehold(page, `下一戶${stamp}`)

  // 櫃台大搜尋框：打姓名，Enter 開第一筆
  await page.fill('#q', `冒煙${stamp}`)
  await expect(page.getByRole('link', { name: `冒煙${stamp}` })).toBeVisible()
  await page.locator('#q').press('Enter')
  await expect(page).toHaveURL(new RegExp(`/households/${h.id}$`))

  // 全戶光明燈 + 戶長太歲燈
  await page.getByRole('button', { name: '全戶安光明燈' }).click()
  const taisui = page.getByRole('button', { name: `冒煙${stamp} 太歲燈`, exact: true })
  await taisui.click()
  await expect(taisui).toHaveAttribute('data-status', 'add')
  // 鍵盤：方向鍵左移到文昌燈、空白鍵切換、再切回來
  await taisui.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('button', { name: `冒煙${stamp} 文昌燈`, exact: true })).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: `冒煙${stamp} 文昌燈`, exact: true })).toHaveAttribute('data-status', 'none')

  const due = isMobile ? page.locator('.fixed strong') : page.getByTestId('due')
  await expect(due).toHaveText('NT$ 900')

  // Ctrl+Enter 第一次打開確認框，第二次確認收款
  await page.keyboard.press('Control+Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('確認收款 NT$ 900 並存檔？')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText(/已存檔並收款：單號 #\d+/)).toBeVisible()
  await expect(page.getByRole('link', { name: '列印本單安燈卡' })).toBeVisible()
  await expect(page.getByRole('button', { name: `冒煙${stamp} 光明燈`, exact: true })).toHaveAttribute('data-status', 'existing')

  // 游標已在「下一戶」搜尋框，直接打字換戶
  const next = page.locator('#next-q')
  await expect(next).toBeFocused()
  await next.fill(`下一戶${stamp}`)
  await expect(page.getByRole('option').first()).toContainText(`戶 ${other.householdNumber}`)
  await next.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/households/${other.id}$`))
  await expect(page.getByText(/已存檔並收款/)).toHaveCount(0) // 換戶後整頁重來，上一戶的橫幅不帶過去
})

test('closing page lists today\'s payment', async ({ page }) => {
  await page.goto('/closing')
  await expect(page.getByRole('heading', { name: '收款與日結' })).toBeVisible()
  await expect(page.getByText('系統合計（只算現金）')).toBeVisible()
})
