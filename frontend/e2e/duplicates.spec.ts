import { expect, test, type Locator, type Page } from '@playwright/test'
import { createHousehold, login } from './helpers'

const BIRTH = { birthGanzhi: '甲子', birthMonth: 3, birthDay: 15 }

/** 新建的戶號最大，可能在後面幾頁：一頁一頁翻到看得到為止。 */
async function showGroup(page: Page, group: Locator) {
  await expect(page.locator('[data-duplicate-group]').first()).toBeVisible()
  const next = page.getByRole('button', { name: '下一頁' }).first()
  for (let n = 2; await group.count() === 0 && await next.count() > 0 && await next.isEnabled(); n++) {
    await next.click()
    // 等換完頁再看，不然會點到已經停用的「下一頁」
    await expect(page.getByText(`第 ${n} / 共`).first()).toBeVisible()
  }
  await expect(group).toBeVisible()
}

test.beforeEach(async ({ page }) => { await login(page) })

test('warns before saving a duplicate, lists the pair, and hides it once marked as not a duplicate', async ({ page }) => {
  const name = `重複${Date.now().toString().slice(-6)}`
  const a = await createHousehold(page, name, '重複路1號', BIRTH)
  await page.goto('/households/new')
  await page.locator('#h-addr').fill('重複路2號')
  await page.locator('#p0-name').fill(name)
  await page.locator('#p0-gz').fill('甲子')
  await page.locator('#p0-gz').press('Enter')
  await page.locator('#p0-mo').fill('3')
  await page.locator('#p0-dy').fill('15')
  await page.getByRole('button', { name: '建立戶' }).click()
  const warning = page.getByRole('alertdialog')
  await expect(warning).toContainText(`戶 ${a.householdNumber}`)
  await warning.getByRole('button', { name: '返回修改' }).click()
  await expect(page).toHaveURL(/\/households\/new$/)
  await page.getByRole('button', { name: '建立戶' }).click()
  await warning.getByRole('button', { name: '仍要存檔' }).click()
  await expect(page).toHaveURL(/\/households\/\d+$/)

  await page.goto('/registry')
  await page.getByRole('link', { name: '疑似重複' }).click()
  await page.getByRole('radio', { name: /很可能/ }).click()
  const group = page.getByRole('region', { name: `疑似重複：${name}` })
  await showGroup(page, group)
  await expect(group).toContainText('姓名和生辰（年月日）相同')
  await group.getByRole('button', { name: '不是重複' }).click()
  await expect(group).toHaveCount(0)
  await page.getByRole('button', { name: '復原' }).click()
  await expect(group).toHaveCount(1)
})

test('deletes one of the pair with a new head, and it can be restored from its household', async ({ page }) => {
  const name = `重刪${Date.now().toString().slice(-6)}`
  await createHousehold(page, name, '重刪路1號', BIRTH)
  const b = await createHousehold(page, name, '重刪路2號', BIRTH)
  await page.goto('/registry/duplicates?level=LIKELY')
  const group = page.getByRole('region', { name: `疑似重複：${name}` })
  await showGroup(page, group)
  await group.getByRole('button', { name: `刪除戶 ${b.householdNumber} 的 ${name}` }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#dr').fill('重複建檔')
  await expect(dialog.getByRole('button', { name: '確認刪除' })).toBeDisabled()
  await dialog.locator('#nh').click()
  await page.getByRole('option', { name: `${name}妻` }).click()
  await dialog.getByRole('button', { name: '確認刪除' }).click()
  await expect(group).toHaveCount(0)

  await page.goto(`/households/${b.id}`)
  await page.getByText('已刪除成員（1）').click()
  await page.getByRole('button', { name: '復原', exact: true }).click()
  await expect(page.locator('[data-member-row]')).toHaveCount(2)
})
