import { expect, test } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

test('print hub opens the application form and lantern cards in a new tab', async ({ page, context }) => {
  await page.goto('/print')
  await expect(page.getByRole('heading', { name: '列印' })).toBeVisible()

  const [form] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '八卦轉運斗（該年有安八卦斗的戶）' }).click()])
  await form.waitForLoadState()
  await expect(form.locator('.sheet').first()).toBeVisible()
  await expect(form.getByRole('button', { name: '列印' })).toBeVisible()
  await expect(form.getByRole('button', { name: '下載 PDF' })).toBeVisible()
  expect(await form.locator('.sheet').count()).toBeGreaterThan(10)
  await form.close()
})

test('household cards print page shows A4 sheets and the server PDF download works', async ({ page }) => {
  const year = 2026
  await page.goto(`/print/cards?householdId=1439&year=${year}`)
  await expect(page.locator('.sheet').first()).toBeVisible()
  await expect(page.getByText(/安燈卡/).first()).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載 PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^安燈卡 .*\.pdf$/)
})

test('on Android, 下載 PDF really downloads the file from the tap, with the Chinese name, and says it is being made @mobile', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'Android 專用')
  await page.goto('/print/cards?householdId=1439&year=2026')
  await expect(page.locator('.sheet').first()).toBeVisible()
  const button = page.getByRole('button', { name: '下載 PDF' })
  // 伺服器轉檔有時很快，先讓回應晚 2 秒，才看得到「正在產生」那段
  await page.route('**/api/print/pdf?**', async (route) => { await new Promise((r) => setTimeout(r, 2000)); await route.continue() })
  const downloading = page.waitForEvent('download')
  await button.click()
  // 伺服器轉檔要幾秒：按鈕停用、顯示正在產生，避免連按
  await expect(page.getByRole('button', { name: '正在產生 PDF…' })).toBeDisabled()
  await expect(page.locator('[data-pdf-notice]')).toContainText('正在產生 PDF')
  const download = await downloading
  expect(download.suggestedFilename()).toBe('安燈卡 第 636 戶 民國115年.pdf')
  expect(download.url()).toMatch(/\/api\/print\/pdf\?path=%2Fprint%2Fcards%3FhouseholdId%3D1439%26year%3D2026&token=[a-z0-9]+$/)
  const file = await download.path()
  const { readFileSync } = await import('node:fs')
  expect(readFileSync(file).subarray(0, 4).toString()).toBe('%PDF')
  // 頁面還在（不是換頁），伺服器回的 cookie 讓提示改成已下載
  await expect(page.locator('.sheet').first()).toBeVisible()
  await expect(page.locator('[data-pdf-notice]')).toContainText('PDF 已下載', { timeout: 15_000 })
  await expect(page.getByRole('button', { name: '下載 PDF' })).toBeEnabled()
})

test('on an iPhone, 下載 PDF opens the PDF in a new tab (inline) and the toolbar says how to save it @iphone', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'webkit', 'iPhone 專用')
  await page.goto('/print/cards?householdId=1439&year=2026')
  await expect(page.locator('.sheet').first()).toBeVisible()
  await expect(page.locator('[data-pdf-notice]')).toHaveText('PDF 會在新分頁打開，按「分享」→「儲存到檔案」')
  const [request, tab] = await Promise.all([
    context.waitForEvent('request', (r) => r.url().includes('/api/print/pdf')),
    context.waitForEvent('page'),
    page.getByRole('button', { name: '下載 PDF' }).click(),
  ])
  expect(tab).not.toBe(page)
  const url = request.url()
  expect(url).toMatch(/\/api\/print\/pdf\?path=%2Fprint%2Fcards%3FhouseholdId%3D1439%26year%3D2026&inline=true&token=[a-z0-9]+$/)
  // 轉檔期間按鈕停用（不會連開兩個分頁），伺服器回 cookie 後才說已開啟
  await expect(page.locator('[data-pdf-notice]')).toHaveText('PDF 已在新分頁開啟，按「分享」→「儲存到檔案」', { timeout: 30_000 })
  await expect(page.getByRole('button', { name: '下載 PDF' })).toBeEnabled()
  const res = await page.request.get(url.replace(/&token=[a-z0-9]+$/, ''))
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('application/pdf')
  expect(res.headers()['content-disposition']).toMatch(/^inline;.*\.pdf/)
})

test('print pages use the cached Kai font and do not pull the UI fonts @mobile @iphone', async ({ context, isMobile }) => {
  test.skip(!isMobile, '手機專用')
  // 列印頁都是新分頁開的
  const page = await context.newPage()
  const fonts: string[] = []
  page.on('response', (r) => { if (/\.woff2/.test(r.url())) fonts.push(`${r.url().replace(/^.*\//, '')} ${r.headers()['cache-control']}`) })
  await page.goto('/print/cards?householdId=1439&year=2026')
  await expect(page.locator('.sheet').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // 同一個檔可能回報兩次（預先載入＋CSS 用到時從記憶體快取拿），只看檔名
  expect([...new Set(fonts)]).toEqual(['LXGWWenKaiTC-Regular.woff2 max-age=2592000, public'])
})

test('八卦小卡: men and women print separately, one card per bagua on A4 sheets of 18, and the server PDF download works', async ({ page, context }) => {
  await page.goto('/print')
  await page.locator('#bagua-card-scope').click()
  await page.getByRole('option', { name: '輸入戶號印單戶' }).click()
  await page.locator('#bagua-card-household').fill('636')
  await expect(page.getByText('第 636 戶，戶長 陳俊文')).toBeVisible()
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '八卦小卡（男）' }).click()])
  await tab.waitForLoadState()
  expect(tab.url()).toMatch(/\/print\/bagua-cards\?householdId=1439&year=\d+&gender=M$/)
  await tab.close()

  await page.goto('/print/bagua-cards?householdId=1439&year=2026&gender=M')
  const sheets = page.locator('[data-bagua-sheet]')
  await expect(sheets.first()).toBeVisible()
  const cards = await page.locator('[data-bagua-card]').count()
  expect(cards).toBeGreaterThan(0)
  expect(await sheets.count()).toBe(Math.ceil(cards / 18))
  expect(await sheets.first().locator('[data-bagua-card]').count()).toBe(Math.min(cards, 18))
  // 每張卡 58×45mm（96dpi 下約 219×170px），不會被內容撐大
  const box = (await page.locator('[data-bagua-card]').first().boundingBox())!
  expect(box.width).toBeCloseTo((58 / 25.4) * 96, 0)
  expect(box.height).toBeCloseTo((45 / 25.4) * 96, 0)
  await expect(page.locator('[data-bagua-card]').first()).toContainText('陳俊文')
  await expect(page.locator('[data-bagua-card]').first()).toContainText('140巷57號')
  await expect(page.getByRole('button', { name: '直書' })).toHaveCount(0)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載 PDF' }).click()
  expect((await download).suggestedFilename()).toBe('八卦小卡 第 636 戶 男 民國115年.pdf')
})

test('制星補運文疏: one sheet per bagua lamp with its name in red, one believer title by gender, and dates in Chinese numerals', async ({ page, context }) => {
  const year = 2027
  const { id, householdNumber } = await createHousehold(page, `文疏${Date.now()}`)
  await page.evaluate(async ({ id, year }) => {
    const types: { id: number; name: string }[] = await (await fetch('/api/light-types')).json()
    const type = (name: string) => types.find((t) => t.name === name)!.id
    const members: { id: number; gender: string }[] = (await (await fetch(`/api/households/${id}?year=${year}`)).json()).members
    const man = members.find((m) => m.gender === 'M')!.id
    const woman = members.find((m) => m.gender === 'F')!.id
    const items = [[woman, '制劍鋒'], [woman, '補財庫'], [woman, '剪刀板鐵掃帚'], [man, '制太陰'], [man, '光明燈']]
      .map(([memberId, name]) => ({ memberId, lightTypeId: type(name as string), action: 'ADD' }))
    const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year, householdId: id, items }) })
    if (!res.ok) throw new Error(await res.text())
  }, { id, year })

  await page.goto('/print')
  await page.locator('#wenshu-scope').click()
  await page.getByRole('option', { name: '輸入戶號印單戶' }).click()
  await page.locator('#wenshu-household').fill(String(householdNumber))
  await expect(page.getByText(`第 ${householdNumber} 戶，戶長`)).toBeVisible()
  await page.getByLabel('今涓月').fill('12')
  await page.getByLabel('今涓日').fill('7')
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '印文疏' }).click()])
  await tab.waitForLoadState()
  expect(tab.url()).toContain(`/print/wenshu?householdId=${id}&year=${year}`)

  const sheets = tab.locator('.wenshu-sheet')
  await expect(sheets).toHaveCount(4)
  await expect(tab.locator('[data-print-toolbar]')).toContainText('4 張')
  expect(await tab.locator('[data-bagua]').allTextContents()).toEqual(['制太陰', '補財庫', '制劍鋒', '剪刀板鐵掃帚'])
  await expect(tab.locator('[data-bagua]').first()).toHaveCSS('color', 'rgb(208, 18, 27)')
  // 紅字斗名接在「制運」下面、「全消」上面，六個字的「剪刀板鐵掃帚」也不壓到前後的字和左右欄；地址旁不再有生辰框
  for (let i = 0; i < 4; i++) {
    const place = await sheets.nth(i).evaluate((sheet) => {
      const textBox = (el: Element) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return range.getBoundingClientRect()
      }
      const red = sheet.querySelector('[data-bagua]')!
      const column = red.parentElement!
      const r = textBox(red), col = column.getBoundingClientRect()
      // 每行外面包一層加欄距的框，左右欄是外框的兄弟，字在它們裡面那層
      const neighbours = [column.parentElement!.previousElementSibling, column.parentElement!.nextElementSibling].map((c) => [...c!.firstElementChild!.children].map(textBox))
      return {
        afterZhiyun: r.top - textBox(red.previousElementSibling!).bottom,
        beforeQuanxiao: textBox(sheet.querySelector('[data-quanxiao]')!).top - r.bottom,
        insideColumn: r.left >= col.left - 0.5 && r.right <= col.right + 0.5,
        overlapsNeighbour: neighbours.flat().some((b) => b.width > 0 && b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom),
        borderedBoxes: [...sheet.querySelectorAll('*')].filter((el) => getComputedStyle(el).borderTopWidth !== '0px').length,
      }
    })
    expect(place.afterZhiyun).toBeGreaterThan(0)
    expect(place.beforeQuanxiao).toBeGreaterThan(0)
    expect(place.insideColumn).toBe(true)
    expect(place.overlapsNeighbour).toBe(false)
    expect(place.borderedBoxes).toBe(0)
  }
  for (let i = 1; i < 4; i++) {
    const woman = await sheets.nth(i).textContent()
    expect(woman).toContain('信女八卦制星移運轉運行')
    expect(woman).not.toContain('信士')
  }
  const man = await sheets.first().textContent()
  expect(man).toContain('信士八卦制星移運轉運行')
  expect(man).not.toContain('信女')
  expect(man).toMatch(/今涓 \S+ 年 十二 月 初七 日/)
  const ritualYear = man!.match(/今涓 (\S+) 年/)![1]
  expect(man).toContain(`天運${ritualYear}年`)
  await expect(tab.locator('[data-print-notice]')).toHaveCount(0)
  // 文佛下方的姓名（「文疏」加 13 位數字，15 個字）縮字後夾在「文佛」與「信士…」之間，不壓字、不出紙
  for (let i = 0; i < 4; i++) {
    const gap = await sheets.nth(i).evaluate((sheet) => {
      const textBox = (el: Element) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return range.getBoundingClientRect()
      }
      const name = sheet.querySelector('[data-buddha-name]')!
      const buddha = name.previousElementSibling!
      const believer = sheet.querySelector('[data-believer-line]')!
      const n = textBox(name), sheetBox = sheet.getBoundingClientRect()
      return {
        afterBuddha: n.top - textBox(buddha).bottom, beforeBelieverLine: textBox(believer).top - n.bottom,
        inside: n.left >= sheetBox.left && n.right <= sheetBox.right && n.bottom <= sheetBox.bottom, text: name.textContent,
      }
    })
    expect(gap.text).toMatch(/^文疏\d+(妻)?$/)
    expect(gap.afterBuddha).toBeGreaterThan(0)
    expect(gap.beforeBelieverLine).toBeGreaterThan(0)
    expect(gap.inside).toBe(true)
  }
  const download = tab.waitForEvent('download')
  await tab.getByRole('button', { name: '下載 PDF' }).click()
  expect((await download).suggestedFilename()).toBe(`制星補運文疏 第 ${householdNumber} 戶.pdf`)
})

test('疏文名單: 天運 in the footer is this lunar year (the ceremony year), pinned in the URL and editable', async ({ page }) => {
  await page.goto('/print/name-list?year=2027&category=BAGUA')
  const input = page.getByLabel('天運年')
  await expect(input).toBeVisible()
  const thisYear = await page.evaluate(() => {
    const parts = new Intl.DateTimeFormat('en-US-u-ca-chinese', { timeZone: 'Asia/Taipei', year: 'numeric' }).formatToParts(new Date())
    const year = Number(parts.find((p) => (p.type as string) === 'relatedYear')!.value)
    return '甲乙丙丁戊己庚辛壬癸'[(year - 4) % 10] + '子丑寅卯辰巳午未申酉戌亥'[(year - 4) % 12]
  })
  await expect(input).toHaveValue(thisYear)
  await expect(page).toHaveURL(new RegExp(`petitionYear=${encodeURIComponent(thisYear)}`))
  if (await page.locator('.sheet').count()) await expect(page.locator('[data-petition-year]').first()).toHaveText(thisYear)
  await input.fill('115')
  await expect(page).toHaveURL(/petitionYear=115/)
  if (await page.locator('.sheet').count()) await expect(page.locator('[data-petition-year]').first()).toHaveText('丙午')
})

test('頌經名冊: four lamps from the print hub, nine large rows a page in surname-stroke order, and the server PDF download works', async ({ page, context }) => {
  test.setTimeout(240_000) // 115 年四種燈三百多頁，列印頁比單戶久
  await page.goto('/print')
  await page.locator('#chant-year').click()
  await page.getByRole('option', { name: /民國 115 年/ }).click()
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '八卦', exact: true }).click()])
  await tab.waitForLoadState()
  expect(tab.url()).toMatch(/\/print\/chant-list\?year=2026&sheet=BAGUA$/)
  await expect(tab.locator('[data-chant-sheet="八卦"]').first()).toBeVisible()
  expect(await tab.locator('[data-chant-sheet]:not([data-chant-sheet="八卦"])').count()).toBe(0)
  await tab.close()

  const api = await page.request.get('/api/print/chant-list?year=2026')
  const list = await api.json() as { sheets: { title: string; people: { name: string }[] }[] }
  expect(list.sheets.map((s) => s.title)).toEqual(['光明', '文昌', '太歲', '八卦'])

  await page.goto('/print/chant-list?year=2026')
  const sheets = page.locator('[data-chant-sheet]')
  await expect(sheets.first()).toBeVisible()
  const total = list.sheets.reduce((n, s) => n + Math.ceil(s.people.length / 9), 0)
  expect(await sheets.count()).toBe(total)
  for (const s of list.sheets.filter((x) => x.people.length > 0)) {
    const first = page.locator(`[data-chant-sheet="${s.title}"]`).first()
    await expect(first.locator('[data-chant-row]')).toHaveCount(Math.min(9, s.people.length))
    // 每張從 1 編號，照 API 的姓氏筆畫順序
    await expect(first.locator('[data-col="number"]').first()).toHaveText('1')
    const names = await first.locator('[data-col="name"]').allTextContents()
    expect(names.map((n) => n.replace(/　/g, ''))).toEqual(s.people.slice(0, 9).map((p) => p.name))
  }
  // 列高 49.5pt、姓名 36pt，跟 Excel 範本一樣
  const row = page.locator('[data-chant-row]').first()
  expect((await row.boundingBox())!.height).toBeCloseTo((49.5 / 72) * 96, 0)
  expect(await row.locator('[data-col="name"]').evaluate((e) => getComputedStyle(e).fontSize)).toBe('48px')
  await expect(page.locator('[data-print-toolbar]')).toContainText(`光明 ${list.sheets[0].people.length} 人`)

  // 下載 PDF 用文昌一種（二十幾頁），整本三百多頁的轉檔另外用 API 產生
  await page.goto(`/print/chant-list?year=2026&sheet=2`)
  await expect(page.locator('[data-chant-sheet="文昌"]').first()).toBeVisible()
  const download = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: '下載 PDF' }).click()
  expect((await download).suggestedFilename()).toBe('頌經名冊 文昌 民國115年.pdf')
})
