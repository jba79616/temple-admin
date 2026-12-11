import { expect, test } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

/** 整個櫃台流程只用鍵盤：/ 找戶 → 開戶 → 1、↓、2、Shift+3、B 選八卦斗 → Ctrl+Enter → Enter → 下一戶搜尋框。 */
test('keyboard only: search, light lanterns, pick a bagua, confirm the payment and go on to the next household', async ({ page }) => {
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `鍵盤${stamp}`)
  const other = await createHousehold(page, `鍵盤次戶${stamp}`)
  await page.goto('/closing')
  await expect(page.getByRole('heading', { name: '收款與日結' })).toBeVisible()

  // 任何畫面按 / 跳到找戶框
  await page.keyboard.press('/')
  await expect(page.locator('#hq')).toBeFocused()
  await page.keyboard.type(`鍵盤${stamp}`)
  await expect(page.getByRole('option').first()).toContainText(`戶 ${h.householdNumber}`)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/households/${h.id}$`))

  // 焦點落在第一位成員那一列
  const rows = page.locator('[data-member-row]')
  const cell = (row: number, col: number) => rows.nth(row).locator('button[data-chip]').nth(col)
  await expect(cell(0, 0)).toBeFocused()
  await expect(rows.nth(0)).toContainText(`鍵盤${stamp}`)

  await page.keyboard.press('1') // 戶長：第 1 欄
  await expect(cell(0, 0)).toHaveAttribute('data-status', 'add')
  await page.keyboard.press('ArrowDown')
  await expect(cell(1, 0)).toBeFocused()
  await page.keyboard.press('2') // 妻：第 2 欄
  await expect(cell(1, 1)).toHaveAttribute('data-status', 'add')
  await page.keyboard.press('Shift+Digit3') // 全戶：第 3 欄
  await expect(cell(0, 2)).toHaveAttribute('data-status', 'add')
  await expect(cell(1, 2)).toHaveAttribute('data-status', 'add')
  await expect(page.locator('thead button[data-chip]').nth(2)).toHaveAttribute('aria-pressed', 'true')

  // B：妻的八卦斗選單，打字篩選、Enter 勾、Esc 回到該列
  await page.keyboard.press('b')
  const filter = page.getByRole('combobox', { name: `篩選 鍵盤${stamp}妻 的八卦斗` })
  await expect(filter).toBeFocused()
  await page.keyboard.type('補財庫')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option', { name: /補財庫/ })).toHaveAttribute('data-status', 'add')
  await page.keyboard.press('Escape')
  const bagua = page.getByRole('button', { name: `鍵盤${stamp}妻 八卦斗` })
  await expect(bagua).toBeFocused()
  await expect(bagua).toHaveText('1 型')

  const due = (await page.getByTestId('due').textContent())!
  expect(due).not.toBe('NT$ 0')

  // Ctrl+Enter 開確認框，焦點在「確認收款」，Enter 存檔
  await page.keyboard.press('Control+Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(`確認收款 ${due} 並存檔？`)
  await expect(dialog).toContainText('新增 5 盞')
  await expect(page.locator('#confirm-save')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/已存檔並收款：單號 #\d+/)).toBeVisible()
  await expect(cell(1, 1)).toHaveAttribute('data-status', 'existing')

  // 焦點回到「下一戶」搜尋框，直接打下一戶
  await expect(page.locator('#next-q')).toBeFocused()
  await page.keyboard.type(`鍵盤次戶${stamp}`)
  await expect(page.getByRole('option').first()).toContainText(`戶 ${other.householdNumber}`)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/households/${other.id}$`))
  await expect(cell(0, 0)).toBeFocused()
  await expect(rows.nth(0)).toContainText(`鍵盤次戶${stamp}`)
})

test('single-key shortcuts do nothing while typing in a box, and ? lists them', async ({ page }) => {
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `快捷${stamp}`)
  await page.goto(`/households/${h.id}`)
  const first = page.locator('[data-member-row]').first().locator('button[data-chip]').first()
  await expect(first).toBeFocused()

  await page.locator('#newName').focus()
  await page.keyboard.type('1s')
  await page.keyboard.press('Shift+Digit1')
  await expect(page.locator('#newName')).toHaveValue('1s!')
  await expect(first).toHaveAttribute('data-status', 'none')
  await expect(page.getByTestId('due')).toHaveText('NT$ 0')

  await first.focus()
  await page.keyboard.press('Shift+Slash')
  const help = page.getByRole('dialog', { name: '鍵盤快捷鍵' })
  await expect(help).toBeVisible()
  await page.keyboard.press('1')
  await expect(first).toHaveAttribute('data-status', 'none')
  await page.keyboard.press('Escape')
  await expect(help).toHaveCount(0)
  await page.keyboard.press('.')
  await expect(page.getByRole('menuitem', { name: '改生辰資料' })).toBeVisible()
})
