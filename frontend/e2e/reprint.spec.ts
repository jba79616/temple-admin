import { expect, test, type Page } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

/** 建一戶、夫妻各點燈（API），回傳年度與戶號。 */
async function lightUp(page: Page, name: string) {
  const { id, householdNumber } = await createHousehold(page, name)
  const year = await page.evaluate(async ({ id }) => {
    const year: number = (await (await fetch('/api/reprint')).json()).year
    const types: { id: number; name: string }[] = await (await fetch('/api/light-types')).json()
    const type = (n: string) => types.find((t) => t.name === n)!.id
    const members: { id: number; gender: string }[] = (await (await fetch(`/api/households/${id}?year=${year}`)).json()).members
    const man = members.find((m) => m.gender === 'M')!.id
    const woman = members.find((m) => m.gender === 'F')!.id
    const items = [[man, '光明燈'], [woman, '光明燈'], [woman, '制劍鋒']].map(([memberId, n]) => ({ memberId, lightTypeId: type(n as string), action: 'ADD' }))
    const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year, householdId: id, items }) })
    if (!res.ok) throw new Error(await res.text())
    return year
  }, { id })
  return { year, householdNumber }
}

test('補印: newcomers show up as unprinted, a batch prints on the existing page and counts only after 印好了', async ({ page, context }) => {
  const name = `補印${Date.now()}`
  const { householdNumber } = await lightUp(page, name)

  await page.goto('/print')
  await page.getByRole('link', { name: '開補印頁' }).click()
  await expect(page.getByRole('heading', { name: '補印' })).toBeVisible()

  // 只印這一戶，別的測試留下的燈不管
  await page.getByLabel('依戶號重印').click()
  await page.locator('#reprint-households').fill(String(householdNumber))
  const card = page.locator('[data-kind="CARD"]')
  await expect(card).toContainText('3 張（3）')
  await expect(page.locator('[data-kind="CHANT"]')).toContainText('3 人（3）')
  await page.getByRole('checkbox', { name: '印疏文' }).click()
  await page.getByRole('checkbox', { name: '印制星補運文疏' }).click()
  await page.getByRole('checkbox', { name: '印八卦小卡' }).click()
  await page.getByRole('checkbox', { name: '印頌經名冊' }).click()
  await card.getByRole('button', { name: '名單' }).click()
  await expect(page.locator('#units-CARD')).toContainText(name)

  await page.getByRole('button', { name: '產生補印（1 種）' }).click()
  const pending = page.locator('tr[data-batch]').filter({ hasText: '安燈卡' }).filter({ has: page.getByRole('button', { name: '印好了' }) })
  await expect(pending).toHaveCount(1)
  await expect(card).toContainText('3 張（3）')

  const [tab] = await Promise.all([context.waitForEvent('page'), pending.getByRole('button', { name: '列印頁' }).click()])
  await tab.waitForLoadState()
  expect(tab.url()).toMatch(/\/print\/cards\?batch=\d+$/)
  await expect(tab.locator('.sheet')).toHaveCount(1)
  await expect(tab.locator('[data-print-toolbar]')).toContainText('補印第')
  await expect(tab.locator('[data-print-toolbar]')).toContainText('3 張')
  await tab.close()

  // 鍵盤：Enter 確認對話框
  await pending.getByRole('button', { name: '印好了' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('都印好了嗎')
  await page.keyboard.press('Enter')
  await expect(card).toContainText('3 張（0）')

  const done = page.locator('tr[data-batch]').filter({ hasText: '已印' }).first()
  await done.getByRole('button', { name: '取消已印標記' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '取消已印標記' }).click()
  await expect(card).toContainText('3 張（3）')
})

test('補印的頌經名冊接著原名冊的序號編，不印封面', async ({ page, context }) => {
  const name = `名冊${Date.now()}`
  const { householdNumber } = await lightUp(page, name)
  await page.goto('/print/reprint')
  await page.getByLabel('依戶號重印').click()
  await page.locator('#reprint-households').fill(String(householdNumber))
  await expect(page.locator('[data-kind="CHANT"]')).toContainText('3 人（3）')
  for (const kind of ['安燈卡', '疏文', '制星補運文疏', '八卦小卡']) await page.getByRole('checkbox', { name: `印${kind}` }).click()
  const summary = await page.evaluate(async () => (await (await fetch('/api/reprint')).json()) as { chantSheets: { title: string; lastNumber: number }[] })
  const last = summary.chantSheets.find((s) => s.title === '光明')!.lastNumber
  await page.getByRole('button', { name: '產生補印（1 種）' }).click()
  const pending = page.locator('tr[data-batch]').filter({ hasText: '頌經名冊' }).filter({ has: page.getByRole('button', { name: '印好了' }) })
  await expect(pending).toContainText(`新編 第 ${last + 1}～`)

  const [tab] = await Promise.all([context.waitForEvent('page'), pending.getByRole('button', { name: '列印頁' }).click()])
  await tab.waitForLoadState()
  await expect(tab.locator('[data-chant-cover]')).toHaveCount(0)
  await expect(tab.locator('.sheet').first()).toHaveAttribute('data-chant-sheet', '光明')
  await expect(tab.locator('[data-print-toolbar]')).toContainText(`光明 2 人（第 ${last + 1}～${last + 2} 號）`)
  await expect(tab.locator('[data-chant-sheet="光明"] [data-col="number"]').first()).toHaveText(String(last + 1))
  await tab.close()
  await pending.getByRole('button', { name: '放棄' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '放棄' }).click()
  await expect(pending).toHaveCount(0)
})
