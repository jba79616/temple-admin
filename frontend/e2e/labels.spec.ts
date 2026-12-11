import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers'

/** 帖子標籤的位置微調與校正頁。會改後端的位移設定，每個測試結束前改回 0。 */
test.beforeEach(async ({ page }) => { await login(page) })

async function setOffsets(page: Page, y: string, x: string) {
  for (const [key, value] of [['label_offset_y', y], ['label_offset_x', x]]) {
    const res = await page.request.put(`/api/configs/${key}`, { data: { value } })
    expect(res.ok()).toBe(true)
  }
}

test.afterEach(async ({ page }) => { await setOffsets(page, '0', '0') })

test('toolbar offset fields step by 0.5, move the labels at once and save for the server PDF', async ({ page }) => {
  await setOffsets(page, '0', '0')
  await page.goto('/print/labels')
  const grid = page.locator('.sheet .grid').first()
  await expect(grid).toBeVisible()
  expect(await grid.evaluate((el) => el.style.transform)).toBe('')
  const y = page.getByRole('spinbutton', { name: '上下位移（公釐，正數往下）' })
  const x = page.getByRole('spinbutton', { name: '左右位移（公釐，正數往右）' })
  await expect(y).toHaveValue('0')

  await y.press('ArrowUp')
  await y.press('ArrowUp')
  await y.press('ArrowUp')
  await x.fill('-2')
  await expect(y).toHaveValue('1.5')
  expect(await grid.evaluate((el) => el.style.transform)).toBe('translate(-2mm, 1.5mm)')
  await expect(page.locator('[data-label-offset-status]')).toHaveText('已儲存，所有電腦與下載 PDF 都套用')

  const configs = await (await page.request.get('/api/configs')).json() as { key: string; value: string }[]
  expect(configs.find((c) => c.key === 'label_offset_y')!.value).toBe('1.5')
  expect(configs.find((c) => c.key === 'label_offset_x')!.value).toBe('-2')

  // 重新整理（等於另一台電腦）一樣套用
  await page.reload()
  await expect(page.getByRole('spinbutton', { name: '上下位移（公釐，正數往下）' })).toHaveValue('1.5')
  expect(await page.locator('.sheet .grid').first().evaluate((el) => el.style.transform)).toBe('translate(-2mm, 1.5mm)')

  // 超過範圍：框變紅、不存
  await y.fill('12')
  await expect(page.locator('[data-label-offset-status]')).toContainText('-10 到 10')
  await page.waitForTimeout(1200)
  const after = await (await page.request.get('/api/configs')).json() as { key: string; value: string }[]
  expect(after.find((c) => c.key === 'label_offset_y')!.value).toBe('1.5')
})

test('a change typed right before 下載 PDF is saved before the server renders the PDF', async ({ page }) => {
  await page.goto('/print/labels')
  await expect(page.locator('.sheet').first()).toBeVisible()
  const order: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes('/api/configs/label_offset_y')) order.push('save')
    if (r.url().includes('/api/print/pdf')) order.push('pdf')
  })
  await page.getByRole('spinbutton', { name: '上下位移（公釐，正數往下）' }).fill('2.5')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載 PDF', exact: true }).click()
  expect((await download).suggestedFilename()).toMatch(/^帖子標籤 \d+ 張\.pdf$/)
  expect(order).toEqual(['save', 'pdf'])
})

test('印校正頁 switches to the calibration sheet and opens the print dialog; 下載校正頁 PDF downloads it', async ({ page }) => {
  await setOffsets(page, '3', '-2')
  await page.goto('/print/labels')
  await expect(page.locator('.sheet').first()).toBeVisible()
  await page.evaluate(() => {
    (window as unknown as { printedCalibration: boolean | null }).printedCalibration = null
    window.print = () => { (window as unknown as { printedCalibration: boolean }).printedCalibration = !!document.querySelector('[data-calibration]') }
  })
  await page.getByRole('button', { name: '印校正頁' }).click()
  expect(await page.evaluate(() => (window as unknown as { printedCalibration: boolean | null }).printedCalibration)).toBe(true)
  await expect(page).toHaveURL(/\/print\/labels\?calibration=1$/)
  await expect(page).toHaveTitle('帖子標籤校正頁')
  const sheet = page.locator('[data-calibration]')
  await expect(sheet.locator('[data-calibration-current]')).toHaveText('目前：上下 +3.0mm、左右 -2.0mm')
  await expect(sheet.locator('[data-ruler="vertical"]')).toHaveCount(16)
  await expect(sheet.locator('[data-ruler="horizontal"]')).toHaveCount(3)
  // 0 刻度在畫面上真的落在撕線＋位移的位置（量 SVG 實際畫出來的座標，換成 mm）
  const zero = await sheet.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const pxPerMm = box.width / 210
    const line = el.querySelector('[data-ruler="vertical"][data-tear="99"] [data-tick="0"]')!.getBoundingClientRect()
    const cross = el.querySelector('[data-ruler="horizontal"] [data-tick="0"]')!.getBoundingClientRect()
    return { y: (line.top + line.height / 2 - box.top) / pxPerMm, x: (cross.left + cross.width / 2 - box.left) / pxPerMm }
  })
  expect(zero.y).toBeCloseTo(102, 1)
  expect(zero.x).toBeCloseTo(103, 1)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載校正頁 PDF' }).click()
  expect((await download).suggestedFilename()).toBe('帖子標籤校正頁.pdf')

  await page.getByRole('button', { name: '回到標籤' }).click()
  await expect(page).toHaveURL(/\/print\/labels$/)
  await expect(page.locator('.sheet .grid').first()).toBeVisible()
})

test('下載校正頁 PDF from the labels toolbar gets the calibration sheet from the server', async ({ page }) => {
  await page.goto('/print/labels')
  await expect(page.locator('.sheet').first()).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載校正頁 PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('帖子標籤校正頁.pdf')
  const { readFileSync } = await import('node:fs')
  expect(readFileSync((await file.path())!).subarray(0, 4).toString()).toBe('%PDF')
  await expect(page).toHaveURL(/\/print\/labels$/)
})

test('settings page has the label position field; saving it changes what the labels page uses', async ({ page }) => {
  await page.goto('/settings')
  await expect(page.getByText('帖子標籤位置微調')).toBeVisible()
  const y = page.locator('#cfg-label_offset_y')
  await y.press('ArrowDown')
  await y.press('ArrowDown')
  await expect(y).toHaveValue('-1')
  await y.locator('xpath=ancestor::div[1]').getByRole('button', { name: '儲存' }).click()
  await expect(page.getByText('帖子標籤位置微調 已更新').first()).toBeVisible()
  await page.goto('/print/labels')
  expect(await page.locator('.sheet .grid').first().evaluate((el) => el.style.transform)).toBe('translate(0mm, -1mm)')
})
