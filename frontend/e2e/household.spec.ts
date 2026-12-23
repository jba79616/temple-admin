import { expect, test } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

test('new household: type several members with the keyboard and create them in one go', async ({ page }) => {
  const stamp = Date.now().toString().slice(-6)
  await page.goto('/households/new')

  // 地區自動補完：打「元長」、Enter 選第一筆，游標跳到地址
  await page.locator('#h-region').fill('元長')
  await expect(page.getByRole('option', { name: /雲林縣 元長鄉/ })).toBeVisible()
  await page.locator('#h-region').press('Enter')
  await expect(page.locator('#h-addr')).toBeFocused()
  await page.keyboard.type('新庄88號')

  // 第 1 位：姓名 → 干支（打「甲子」Enter）→ 月 → 日 → 時辰打鐘點
  await page.locator('#p0-name').fill(`建戶${stamp}`)
  await page.locator('#p0-gz').fill('甲子')
  await page.locator('#p0-gz').press('Enter')
  await expect(page.locator('#p0-mo')).toBeFocused()
  await page.keyboard.type('3')
  await page.locator('#p0-dy').fill('15')
  await page.locator('#p0-hr').fill('5')
  await expect(page.getByText('卯時（5–7 點）')).toBeVisible()
  await page.locator('#p0-hr').press('Enter')
  await expect(page.locator('#p0-region')).toBeFocused()

  // 第 2、3 位
  await page.getByRole('button', { name: '新增下一位成員' }).click()
  await expect(page.locator('#p1-name')).toBeFocused()
  await page.keyboard.type(`建戶${stamp}子`)
  await page.getByRole('button', { name: '新增下一位成員' }).click()
  await page.locator('#p2-name').fill(`建戶${stamp}女`)
  await page.locator('#p2-gz').fill('丙')
  await page.getByRole('option', { name: /^丙寅/ }).click()

  await expect(page.getByRole('button', { name: '建立戶（3 人）' })).toBeEnabled()
  await page.keyboard.press('Control+Enter')
  await expect(page).toHaveURL(/\/households\/\d+$/)
  await expect(page.getByText(`建戶${stamp}`, { exact: true }).first()).toBeVisible()
  for (const n of [`建戶${stamp}子`, `建戶${stamp}女`]) await expect(page.getByText(n, { exact: true })).toBeVisible()
  await expect(page.getByText('雲林縣元長鄉')).toBeVisible()
})

test('registry search finds a household by address', async ({ page }) => {
  // 用自己建的門牌找：住址欄顯示的是戶長自己的住址，戶地址符合的舊資料不一定看得到關鍵字，不能只看第一列有沒有「新庄」
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `地址戶${stamp}`, `新庄${stamp}號`)
  await page.goto('/registry?view=households&lit=false&page=0')
  await page.locator('#registry-q').fill(`新庄${stamp}`)
  await expect(page).toHaveURL(/q=%E6%96%B0%E5%BA%84/)
  await expect(page.getByText('共 1 筆').first()).toBeVisible()
  const row = page.locator('tbody tr', { has: page.getByRole('link', { name: `地址戶${stamp}`, exact: true }) })
  await expect(row).toContainText(String(h.householdNumber))
  await expect(row).toContainText(`新庄${stamp}號`)
})
