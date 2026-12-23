import { expect, type Page } from '@playwright/test'

export async function login(page: Page) {
  await page.goto('/')
  await page.locator('#u, #q').first().waitFor()
  if (await page.locator('#u').count()) {
    await page.fill('#u', process.env.E2E_USER ?? 'admin')
    await page.fill('#p', process.env.E2E_PASSWORD ?? 'admin123')
    await page.getByRole('button', { name: '登入' }).click()
  }
  await expect(page.locator('#q')).toBeVisible()
}

/** 建一戶新的（API），回傳 id 與戶號；名字帶時間戳，不會撞到既有資料。head 補戶長的其他欄位（例如生辰）。 */
export async function createHousehold(page: Page, headName: string, address = '測試路1號', head: Record<string, unknown> = {}) {
  return page.evaluate(async ({ name, address, head }) => {
    const res = await fetch('/api/households', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city: '雲林縣', district: '元長鄉', address, phone: '', contactNote: '', notes: '', douHeadName: '', head: { name, gender: 'M', birthMonthIsLeap: false, ...head }, others: [{ name: `${name}妻`, gender: 'F', birthMonthIsLeap: false }] }),
    })
    if (!res.ok) throw new Error(await res.text())
    return (await res.json()) as { id: number; householdNumber: number }
  }, { name: headName, address, head })
}
