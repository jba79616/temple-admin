/** 分頁列要顯示的頁碼（從 0 起算）；'gap' 是省略號。第一頁、最後一頁、目前頁的前後一頁一定顯示。 */
export function pageItems(page: number, pages: number): (number | 'gap')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i)
  const near = new Set([0, pages - 1, page - 1, page, page + 1])
  // 靠近頭尾時多補幾頁，讓按鈕數量固定、不會跳動
  if (page <= 3) [1, 2, 3, 4].forEach((i) => near.add(i))
  if (page >= pages - 4) [pages - 5, pages - 4, pages - 3, pages - 2].forEach((i) => near.add(i))
  const shown = [...near].filter((i) => i >= 0 && i < pages).sort((a, b) => a - b)
  const out: (number | 'gap')[] = []
  shown.forEach((i, k) => {
    if (k > 0 && i - shown[k - 1] > 1) out.push('gap')
    out.push(i)
  })
  return out
}

/** 「跳到第幾頁」欄位：打的是 1 起算的頁碼，回傳 0 起算、夾在範圍內的頁；空白或不是數字回 null（不動作）。 */
export function jumpTarget(text: string, pages: number): number | null {
  const t = text.trim().replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
  if (!/^\d+$/.test(t) || pages < 1) return null
  return Math.min(Math.max(Number(t), 1), pages) - 1
}
