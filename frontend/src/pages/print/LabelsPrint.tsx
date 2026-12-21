import { useEffect, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { useSearchParams } from 'react-router'
import { RulerIcon, Undo2Icon } from 'lucide-react'
import { mailing as mailingApi } from '@/api'
import type { MailingView } from '@/api/types'
import { Button } from '@/components/ui/button'
import { cellPaddingTop, edgeShifts } from '@/lib/labelEdge'
import { addressLetterSpacingPt, browserMeasure, fitLabelAddress, type AddressFit } from '@/lib/labelFit'
import { shiftStyle } from '@/lib/labelOffset'
import { compareForMail, mailable, zipOf } from '@/lib/mailing'
import { printName } from '@/lib/names'
import { cn } from '@/lib/utils'
import LabelCalibrationSheet, { currentOffsetText } from './LabelCalibrationSheet'
import { LabelOffsetControls, useLabelOffsetEditor } from './LabelOffsetControls'
import { LABELS, mm, pt } from './layout'
import PdfButton from './PdfButton'
import { PrintMessage, PrintRoot, PrintToolbar, sheetClass } from './PrintFrame'

const L = LABELS
const ROWS = L.perPage / L.columns
/** 校正頁的網址：同一頁加 ?calibration=1，伺服器轉 PDF 走同一條路 */
export const CALIBRATION_PATH = '/print/labels?calibration=1'

/**
 * 帖子標籤，與它的校正頁（?calibration=1）。工具列上直接改「上下位移」「左右位移」（存在後端，伺服器轉 PDF 也套用），
 * 位移時整頁內容一起平移、每格大小不變；位移 0 時版面跟原本完全一樣。
 * 「邊緣安全距離」只動第 1 排（整組往下）和第 9 排（整組往上），讓內容離紙張上下緣至少這麼遠、避開印表機印不到的邊；
 * 第 2～8 排、字級、左右位置都不變，移動量已把上下位移算進去。
 */
export default function LabelsPrint() {
  const [params, setParams] = useSearchParams()
  const [calibration, setCalibration] = useState(params.get('calibration') === '1')
  const editor = useLabelOffsetEditor()
  const [rows, setRows] = useState<MailingView[] | null>(null)
  /** 每張的地址字級與行數；等字型載入、量完才畫紙張，伺服器轉 PDF 才不會抓到還沒排好的版面 */
  const [fits, setFits] = useState<Map<number, AddressFit> | null>(null)
  const [overseas, setOverseas] = useState(0)
  const [error, setError] = useState('')

  // 校正頁用不到名單；回到標籤才讀
  const needRows = !calibration && rows === null && !error
  useEffect(() => {
    if (!needRows) return
    mailingApi.list()
      .then((all) => {
        setOverseas(all.filter((r) => r.active && r.overseas).length)
        setRows(all.filter(mailable).sort(compareForMail))
      })
      .catch((e) => setError(e instanceof Error ? e.message : '讀取名單失敗'))
  }, [needRows])

  useEffect(() => {
    if (!rows) return
    let cancelled = false
    browserMeasure().then((measure) => {
      if (!cancelled) setFits(new Map(rows.map((r) => [r.id, fitLabelAddress(r.address ?? '', measure)])))
    })
    return () => { cancelled = true }
  }, [rows])

  useEffect(() => {
    document.title = calibration ? '帖子標籤校正頁' : rows ? `帖子標籤 ${rows.length} 張` : '帖子標籤'
  }, [rows, calibration])

  /** 換到校正頁；print 時同一個點擊裡先畫好再叫出列印（手機也算使用者觸發） */
  function openCalibration(print: boolean) {
    flushSync(() => setCalibration(true))
    setParams({ calibration: '1' }, { replace: true })
    if (print) window.print()
  }

  function backToLabels() {
    setCalibration(false)
    setParams({}, { replace: true })
  }

  // 位移要等設定讀到才畫，伺服器轉 PDF 才不會抓到還沒套位移的版面
  if (!editor.ready) return editor.loadError ? <PrintMessage error>讀取設定失敗：{editor.loadError}</PrintMessage> : <PrintMessage>載入中…</PrintMessage>
  const controls = <LabelOffsetControls editor={editor} />

  if (calibration) {
    return (
      <PrintRoot page={L.page}>
        <PrintToolbar title="帖子標籤校正頁" info={currentOffsetText(editor.saved)} controls={controls}
          printLabel="印校正頁" pdfLabel="下載校正頁 PDF" pdfBefore={editor.flush}>
          <Button type="button" size="sm" variant="ghost" onClick={backToLabels}><Undo2Icon />回到標籤</Button>
        </PrintToolbar>
        <LabelCalibrationSheet offset={editor.offset} />
      </PrintRoot>
    )
  }

  if (error) return <PrintMessage error>{error}</PrintMessage>
  if (!rows || !fits) return <PrintMessage>載入中…</PrintMessage>
  const pages: MailingView[][] = []
  for (let i = 0; i < rows.length; i += L.perPage) pages.push(rows.slice(i, i + L.perPage))
  const noZip = rows.filter((r) => zipOf(r) === '').length
  // 有位移時：格子容器整個平移、固定 9 排高（最後一頁也是整張），超出紙張的部分由這張紙裁掉
  const shift = shiftStyle(editor.offset)
  const edges = edgeShifts(editor.edge, editor.offset.y)

  return (
    <PrintRoot page={L.page}>
      <PrintToolbar title="帖子寄送標籤" controls={controls} pdfBefore={editor.flush}
        info={`${rows.length} 張 · ${pages.length} 頁 · 依郵遞區號排序${noZip > 0 ? ` · ${noZip} 張沒有郵遞區號，排在最後` : ''}${overseas > 0 ? ` · ${overseas} 張國外地址不印` : ''}`}>
        <Button type="button" size="sm" variant="outline" onClick={() => openCalibration(true)}><RulerIcon />印校正頁</Button>
        <PdfButton path={CALIBRATION_PATH} label="下載校正頁 PDF" before={editor.flush} />
      </PrintToolbar>
      {pages.length === 0 && <PrintMessage>帖子名單裡沒有要寄送的收件人</PrintMessage>}
      {pages.map((page, pi) => (
        <div key={pi} className={sheetClass(pi === pages.length - 1, cn('w-(--w) min-h-(--h) print:w-auto print:min-h-0', shift && 'overflow-hidden'))}
          style={{ '--w': mm(L.sheetWidth), '--h': mm(L.sheetMinHeight) } as CSSProperties}>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${L.columns}, ${mm(L.cellWidth)})`, gridAutoRows: mm(L.cellHeight), ...(shift && { gridTemplateRows: `repeat(${ROWS}, ${mm(L.cellHeight)})`, ...shift }) }}>
            {page.map((r, i) => {
              const fit = fits.get(r.id) ?? { pt: L.addrPt, lines: 1 }
              return (
              // 位置固定：郵遞區號＋地址第一行、地址第二行、姓名各一條基線；畫面上虛線框對位，列印時不印
              <div key={r.id} data-label-cell="" className="overflow-hidden border border-dashed border-[#ccc] print:border-transparent"
                style={{ padding: `${mm(cellPaddingTop(i, edges))} ${mm(L.cellPaddingRight)} 0 0` }}>
                {/* 地址框固定兩行高（15pt 行距算），一行時第二行空著；三行以上才縮字，再多的裁掉，不壓到姓名 */}
                <div data-address-pt={fit.pt} data-address-lines={fit.lines} className="overflow-hidden"
                  style={{ height: pt(L.addrLines * L.addrLineHeight * L.addrPt), fontSize: pt(fit.pt), letterSpacing: pt(addressLetterSpacingPt(fit.pt)), lineHeight: L.addrLineHeight, paddingLeft: mm(L.addrIndent), textIndent: mm(-L.zipWidth) }}>
                  {/* 郵遞區號固定 15pt，第一行的基線不跟著地址字級變 */}
                  <span className="inline-block" style={{ minWidth: mm(L.zipWidth), paddingRight: mm(L.zipPaddingRight), textIndent: 0, letterSpacing: 0, fontSize: pt(L.addrPt) }}>{zipOf(r)}</span>{r.address}
                </div>
                <div className="text-center whitespace-nowrap" style={{ marginTop: pt(L.nameMarginTopPt), fontSize: pt(L.namePt), lineHeight: L.nameLineHeight }}>{printName(r.name)}</div>
              </div>
              )
            })}
          </div>
        </div>
      ))}
    </PrintRoot>
  )
}
