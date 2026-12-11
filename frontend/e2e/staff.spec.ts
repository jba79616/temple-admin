import { expect, test } from '@playwright/test'
import { createHousehold, login } from './helpers'

const STAFF = { username: process.env.E2E_STAFF_USER ?? 'e2e_staff', password: process.env.E2E_STAFF_PASSWORD ?? 'staff123' }

/** 櫃台（STAFF）看不到管理員功能：使用者、稽核、匯入、改價、作廢、改燈種。 */
test('staff cannot see admin features', async ({ page }) => {
  await login(page)
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `櫃台${stamp}`)
  const orderId = await page.evaluate(async ({ id, name }) => {
    // 建 STAFF 帳號（已有就略過），並開一張單給後面看作廢按鈕
    await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'e2e_staff', password: 'staff123', displayName: '櫃台測試', role: 'STAFF' }) })
    const d = await (await fetch(`/api/households/${id}`)).json()
    const head = d.members.find((m: { name: string }) => m.name === name)
    const types = await (await fetch('/api/light-types')).json()
    const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ householdId: id, items: [{ memberId: head.id, lightTypeId: types[0].id, action: 'ADD' }] }) })
    return res.ok ? (await res.json()).id as number : null
  }, { id: h.id, name: `櫃台${stamp}` })
  await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }))

  await page.goto('/')
  await page.fill('#u', STAFF.username)
  await page.fill('#p', STAFF.password)
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page.locator('#q')).toBeVisible()

  const nav = page.locator('[data-sidebar=sidebar]')
  await expect(nav.getByRole('link', { name: '櫃台' })).toBeVisible()
  for (const admin of ['使用者', '稽核', '舊資料匯入']) await expect(nav.getByRole('link', { name: admin })).toHaveCount(0)
  for (const path of ['/users', '/audit', '/import']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/$/)
  }

  await page.goto(`/households/${h.id}`)
  await page.getByRole('button', { name: `櫃台${stamp}妻 光明燈`, exact: true }).click()
  await expect(page.getByTestId('due')).not.toHaveText('NT$ 0')
  await expect(page.getByRole('button', { name: /^改價 / })).toHaveCount(0)

  if (orderId) {
    await page.goto(`/orders/${orderId}`)
    await expect(page.getByText(`單據 #${orderId}`).first()).toBeVisible()
    await expect(page.getByRole('button', { name: '作廢此單' })).toHaveCount(0)
  }
  await page.goto('/light-types')
  await expect(page.getByText('只有管理員可以修改')).toBeVisible()
  await expect(page.getByRole('button', { name: '新增燈種' })).toHaveCount(0)

  // 帖子標籤位移：看得到、不能改（後端也擋）
  await page.goto('/print/labels')
  await expect(page.locator('.sheet').first()).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: '上下位移（公釐，正數往下）' })).toBeDisabled()
  await expect(page.getByRole('spinbutton', { name: '左右位移（公釐，正數往右）' })).toBeDisabled()
  await expect(page.locator('[data-label-offset-status]')).toHaveText('只有管理員能改位移')
  const res = await page.request.put('/api/configs/label_offset_y', { data: { value: '3' } })
  expect(res.status()).toBe(403)
})
