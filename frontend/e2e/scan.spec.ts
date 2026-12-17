import { expect, test, type Page } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

/** 跟 pages/print/layout.ts 的 FORM、SCAN_FORM 一樣：紙上 mm → 申報單座標 */
const ZOOM = 0.98425
const toLayout = (x: number, y: number) => ({ l: (x - 5) / ZOOM, t: (y - 6.35) / ZOOM })

interface Rect { x: number; y: number; w: number; h: number }
interface SnapRow { memberId: number | null; newSlot: number | null; boxes: { lightTypeId: number; rect: Rect }[]; write?: Rect[] }

async function api<T>(page: Page, path: string): Promise<T> {
  return page.evaluate(async (p) => {
    const res = await fetch(p)
    if (!res.ok) throw new Error(`${p} ${res.status} ${await res.text()}`)
    return res.json()
  }, path) as Promise<T>
}

/**
 * 在列印頁的每一張紙上，照伺服器存的版面快照，在指定的框裡畫勾、在新成員空白列寫字；
 * ticks：戶號 → 每一列（快照順序）要勾的框（0 光明、1 文昌、2 太歲）；names：戶號 → 新成員第 1 列寫的名字。
 */
async function fillForms(page: Page, ticks: Record<number, number[][]>, names: Record<number, string>) {
  const sheets = page.locator('[data-form-sheet]')
  const count = await sheets.count()
  for (let i = 0; i < count; i++) {
    const qr = await sheets.nth(i).locator('[data-scan-qr]').getAttribute('data-scan-qr')
    const m = /Y=(\d+)\|H=(\d+)\|P=(\d+)\/\d+\|V=(\d+)/.exec(qr ?? '')
    expect(m, `第 ${i + 1} 張的 QR`).not.toBeNull()
    const [, year, household, pageNo, version] = m!.map(Number)
    const snap = await api<{ pages: { rows: SnapRow[] }[] }>(page, `/api/scan/forms/${year}/${household}/${version}`)
    const rows = snap.pages[pageNo - 1].rows
    const marks: { l: number; t: number; w: number; h: number; text?: string }[] = []
    ;(ticks[household] ?? []).forEach((boxes, r) => boxes.forEach((b) => {
      const rect = rows[r].boxes[b].rect
      marks.push({ ...toLayout(rect.x, rect.y), w: rect.w / ZOOM, h: rect.h / ZOOM })
    }))
    const name = names[household]
    const slot = rows.find((r) => r.newSlot === 1)
    if (name && slot?.write) {
      const w = slot.write[0]
      marks.push({ ...toLayout(w.x, w.y), w: w.w / ZOOM, h: w.h / ZOOM, text: name })
    }
    await sheets.nth(i).evaluate((sheet, list) => {
      const layer = document.createElement('div')
      layer.style.cssText = 'position:absolute;left:var(--px);top:var(--pt);width:203.2mm;height:286mm'
      const style = document.createElement('style')
      style.textContent = '@media print { [data-test-marks] { left: 0 !important; top: 0 !important } }'
      layer.setAttribute('data-test-marks', '')
      for (const m of list) {
        const el = document.createElement('div')
        el.style.cssText = `position:absolute;left:${m.l}mm;top:${m.t}mm;width:${m.w}mm;height:${m.h}mm`
        el.innerHTML = m.text
          ? `<span style="font-size:18pt;color:#123;font-family:serif;line-height:${m.h}mm">${m.text}</span>`
          : '<svg viewBox="0 0 10 10" style="width:100%;height:100%"><path d="M2 5.5 L4.2 8 L8.5 1.8" fill="none" stroke="#1a237e" stroke-width="0.9" stroke-linecap="round"/></svg>'
        layer.appendChild(el)
      }
      sheet.appendChild(style)
      sheet.appendChild(layer)
    }, marks)
  }
}

test('scan import: upload a PDF of three ticked forms, confirm them with the keyboard only, and the day closing adds up', async ({ page }) => {
  test.setTimeout(240_000)
  const stamp = Date.now() % 100000
  const created = []
  for (const n of ['甲', '乙', '丙']) created.push(await createHousehold(page, `掃描${n}${stamp}`))
  const numbers = created.map((h) => h.householdNumber)
  const config = await api<{ key: string; value: string }[]>(page, '/api/configs')
  const year = Number(config.find((c) => c.key === 'current_year')!.value)
  const types = await api<{ id: number; name: string; price: number; category: string }[]>(page, '/api/light-types')
  const general = types.filter((t) => t.category === 'GENERAL')
  const price = (i: number) => general[i].price
  const before = (await api<{ systemCash: number }>(page, '/api/closings/summary')).systemCash

  // 伺服器版的可掃描申報單（只印這三戶），在上面打勾、寫新成員，轉成 PDF 當作掃描檔
  const print = await page.context().newPage()
  await print.goto(`/print/application-form?scope=ALL&year=${year - 1}&scannable=1&from=${Math.min(...numbers)}&to=${Math.max(...numbers)}`)
  await expect(print.locator('[data-form-sheet]').first()).toBeVisible()
  await expect(print.locator('[data-form-sheet]')).toHaveCount(3)
  await fillForms(print, {
    [numbers[0]]: [[0, 1], [2]],          // 戶長光明、文昌；妻太歲
    [numbers[1]]: [[0]],                  // 戶長光明
    [numbers[2]]: [[], [0], [0]],         // 妻光明；新成員第 1 列光明（快照第 3 列）
  }, { [numbers[2]]: '掃描新' })
  const pdf = await print.pdf({ preferCSSPageSize: true, printBackground: true })
  await print.close()

  await page.goto('/scan')
  await page.locator('#scan-files').setInputFiles({ name: '掃描測試.pdf', mimeType: 'application/pdf', buffer: pdf })
  await page.getByRole('button', { name: '上傳並辨識' }).click()
  await expect(page).toHaveURL(/\/scan\/\d+$/)
  await expect(page.getByText('待確認 3 戶')).toBeVisible({ timeout: 60_000 })

  // 從這裡開始只用鍵盤：Enter 開始確認、每戶 Enter 存檔並跳下一戶
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-scan-confirm]')).toBeVisible()
  await expect(page.getByRole('heading', { name: new RegExp(`戶 ${numbers[0]} `) })).toBeVisible()
  await expect(page.locator('[data-status=add]')).toHaveCount(3)
  await expect(page.locator('[data-due]')).toHaveText(`NT$ ${(price(0) + price(1) + price(2)).toLocaleString('zh-Hant-TW')}`)
  await page.keyboard.press('Enter')

  await expect(page.getByRole('heading', { name: new RegExp(`戶 ${numbers[1]} `) })).toBeVisible()
  await expect(page.locator('[data-status=add]')).toHaveCount(1)
  // ← 回上一戶看一下（已確認），→ 再回來
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { name: new RegExp(`戶 ${numbers[0]} `) })).toBeVisible()
  await expect(page.getByText('已確認存檔', { exact: true })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { name: new RegExp(`戶 ${numbers[1]} `) })).toBeVisible()
  await page.keyboard.press('Enter')

  await expect(page.getByRole('heading', { name: new RegExp(`戶 ${numbers[2]} `) })).toBeVisible()
  await expect(page.locator('[data-new-slot="1"]')).toBeVisible()
  await expect(page.locator('[data-new-slot="1"] [data-lamp][aria-pressed=true]')).toHaveCount(1)
  // 第一次 Enter：新成員有勾燈、有手寫但還沒打姓名，先提醒、不存
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: '有勾燈，但還沒打姓名' })).toBeVisible()
  // Tab 到新成員姓名，照手寫打
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === '新成員第 1 列姓名')) break
    await page.keyboard.press('Tab')
  }
  await expect(page.locator('input[aria-label="新成員第 1 列姓名"]')).toBeFocused()
  await page.keyboard.type('掃描新')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space') // 性別：男 → 女
  await page.keyboard.press('Tab')
  await page.keyboard.type('乙巳')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/scan\/\d+$/)
  await expect(page.getByText('已處理完')).toBeVisible()

  // 三戶各一張單，日結的系統現金多了 6 盞燈的錢
  const expected = price(0) + price(1) + price(2) + price(0) + price(0) + price(0)
  const after = (await api<{ systemCash: number }>(page, '/api/closings/summary')).systemCash
  expect(after - before).toBe(expected)
  for (const h of created) {
    const orders = await api<{ kind: string; items: unknown[]; note: string }[]>(page, `/api/orders?householdId=${h.id}`)
    expect(orders).toHaveLength(1)
    expect(orders[0].note).toContain('掃描匯入')
  }
  const third = await api<{ members: { name: string; gender: string; birthGanzhi: string }[] }>(page, `/api/households/${created[2].id}`)
  expect(third.members.find((m) => m.name === '掃描新')).toMatchObject({ gender: 'F', birthGanzhi: '乙巳' })
  await page.goto('/closing')
  await expect(page.getByText(`NT$ ${after.toLocaleString('zh-Hant-TW')}`).first()).toBeVisible()
})
