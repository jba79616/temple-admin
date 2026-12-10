import { useEffect, useState, type CSSProperties } from 'react'
import { mailing as mailingApi } from '@/api'
import type { MailingView } from '@/api/types'
import { compareForMail, mailable, zipOf } from '@/lib/mailing'
import { printName } from '@/lib/names'
import { LABELS, mm, pt } from './layout'
import { PrintMessage, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'

const L = LABELS

export default function LabelsPrint() {
  const [rows, setRows] = useState<MailingView[] | null>(null)
  const [overseas, setOverseas] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    mailingApi.list()
      .then((all) => {
        setOverseas(all.filter((r) => r.active && r.overseas).length)
        setRows(all.filter(mailable).sort(compareForMail))
      })
      .catch((e) => setError(e instanceof Error ? e.message : '讀取名單失敗'))
  }, [])

  useEffect(() => {
    document.title = rows ? `帖子標籤 ${rows.length} 張` : '帖子標籤'
  }, [rows])

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!rows) return <PrintMessage>載入中…</PrintMessage>
  const pages: MailingView[][] = []
  for (let i = 0; i < rows.length; i += L.perPage) pages.push(rows.slice(i, i + L.perPage))
  const noZip = rows.filter((r) => zipOf(r) === '').length

  return (
    <PrintRoot page={L.page}>
      <PrintToolbar title="帖子寄送標籤"
        info={`${rows.length} 張 · ${pages.length} 頁 · 依郵遞區號排序${noZip > 0 ? ` · ${noZip} 張沒有郵遞區號，排在最後` : ''}${overseas > 0 ? ` · ${overseas} 張國外地址不印` : ''}`} />
      {pages.length === 0 && <PrintMessage>帖子名單裡沒有要寄送的收件人</PrintMessage>}
      {pages.map((page, pi) => (
        <div key={pi} className={sheetClass(pi === pages.length - 1, 'w-(--w) min-h-(--h) print:w-auto print:min-h-0')}
          style={{ '--w': mm(L.sheetWidth), '--h': mm(L.sheetMinHeight) } as CSSProperties}>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${L.columns}, ${mm(L.cellWidth)})`, gridAutoRows: mm(L.cellHeight) }}>
            {page.map((r) => (
              // 畫面上虛線框對位，列印時不印
              <div key={r.id} className="overflow-hidden border border-dashed border-[#ccc] print:border-transparent"
                style={{ padding: `${pt(L.cellPaddingTopPt)} ${mm(L.cellPaddingRight)} 0 0` }}>
                <div style={{ fontSize: pt(L.addrPt), letterSpacing: pt(L.addrLetterSpacingPt), lineHeight: L.addrLineHeight, minHeight: `${L.addrMinHeightEm}em`, paddingLeft: mm(L.addrIndent), textIndent: mm(-L.zipWidth) }}>
                  <span className="inline-block" style={{ minWidth: mm(L.zipWidth), paddingRight: mm(L.zipPaddingRight), textIndent: 0, letterSpacing: 0 }}>{zipOf(r)}</span>{r.address}
                </div>
                <div className="text-center whitespace-nowrap" style={{ marginTop: pt(L.nameMarginTopPt), fontSize: pt(L.namePt), lineHeight: L.nameLineHeight }}>{printName(r.name)}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </PrintRoot>
  )
}
