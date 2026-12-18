import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BookOpenTextIcon, CopyPlusIcon, FileTextIcon, IdCardIcon, ScrollTextIcon, SquareIcon, TagIcon } from 'lucide-react'
import { lightTypes as lightTypesApi, print as printApi, reprint as reprintApi, type LightSelection } from '@/api'
import type { LightType, PrintedCard, ReprintSummary } from '@/api/types'
import { ErrorAlert, Page } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useConfig } from '@/lib/config'
import { pdfDevice, usePdfDownload } from '@/lib/pdf'
import { ganzhiOfYear, rocYear } from '@/lib/roc'
import { lunarDateOf } from '@/lib/wenshu'
import MarkPrintedButton, { printedCardsOf } from './print/MarkPrintedButton'
import BaguaCardSection from './print/BaguaCardSection'
import WenshuSection from './print/WenshuSection'

/** 疏文頁尾的天運年是辦法會那年：按下去當下的農曆年，直接轉 PDF 時伺服器才不會自己重算。沒有農曆資料就不帶，列印頁再補。 */
function petitionYearQuery() {
  const year = lunarDateOf(new Date()).year
  return year ? `&${new URLSearchParams({ petitionYear: year })}` : ''
}

export function YearSelect({ id, years, value, onChange }: { id: string; years: number[]; value: number; onChange: (year: number) => void }) {
  return (
    <Field className="w-auto gap-1.5">
      <FieldLabel htmlFor={id} className="text-xs text-muted-foreground">年度</FieldLabel>
      <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
        <SelectTrigger id={id} className="w-44"><SelectValue /></SelectTrigger>
        <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>民國 {rocYear(y)} 年 {ganzhiOfYear(y)}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  )
}

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">{icon}{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  )
}

export default function PrintPage() {
  const { currentYear } = useConfig()
  const [types, setTypes] = useState<LightType[]>([])
  const [year, setYear] = useState(currentYear)
  const [formYear, setFormYear] = useState(currentYear - 1)
  const [chantYear, setChantYear] = useState(currentYear)
  const [light, setLight] = useState('')
  const [error, setError] = useState('')
  const [asPdf, setAsPdf] = useState(false)
  const [unprintedOnly, setUnprintedOnly] = useState(true)
  // 申報單預設印可掃描版（四角方塊、QR、新成員空白列），收回來可以整批掃描匯入；取消勾選就是跟舊系統一樣的版面
  const [scannable, setScannable] = useState(true)
  // 申報單上印「去年安了什麼」「今年犯太歲，建議安太歲」的淡灰小字：主人看過樣張決定預設印（2026-12-17）
  const [hints, setHints] = useState(true)
  const [downloadedCards, setDownloadedCards] = useState<PrintedCard[] | null>(null)
  const pdf = usePdfDownload(setError)
  const [unprinted, setUnprinted] = useState<ReprintSummary | null>(null)

  useEffect(() => {
    let cancelled = false
    reprintApi.summary(currentYear, { mode: 'UNPRINTED' }).then((s) => !cancelled && setUnprinted(s)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [currentYear])

  useEffect(() => {
    lightTypesApi.list().then((t) => {
      setTypes(t)
      setLight((cur) => (cur !== '' || t.length === 0 ? cur : String(t.find((x) => x.taisui)?.id ?? t[0].id)))
    }).catch((e) => setError(e instanceof Error ? e.message : '讀取燈種失敗'))
  }, [])
  useEffect(() => { setYear(currentYear); setFormYear(currentYear - 1); setChantYear(currentYear) }, [currentYear])

  const years = [currentYear, currentYear - 1, currentYear - 2]
  const formOptions = scannable ? `&scannable=1${hints ? '' : '&hints=0'}` : hints ? '&hints=1' : ''
  const open = async (path: string) => {
    if (!asPdf) {
      window.open(path, '_blank', 'noopener')
      return
    }
    setError('')
    return pdf.download(path)
  }
  const general = types.filter((t) => t.category === 'GENERAL')
  const hasBagua = types.some((t) => t.category === 'BAGUA')
  const lightQuery = light === 'BAGUA' ? 'category=BAGUA' : `lightTypeId=${light}`
  const selection: LightSelection = light === 'BAGUA' ? { category: 'BAGUA' } : { lightTypeId: Number(light) }
  /**
   * 直接下載 PDF 時看不到列印頁的標記按鈕，轉檔前先抓這批卡的 id 留著，PDF 好了才顯示標記按鈕。
   * 電腦與 iPhone 等 id 抓完才開始轉檔，所以名單不會比 PDF 新，之後才進來的燈下次照樣會印。
   * Android 要在點擊當下導到下載網址，只能同時抓：伺服器轉檔要先開 Chrome、載入列印頁才讀資料，
   * 實務上 id 一定先回來，但不是保證；萬一中間剛好有人安燈，那一張會被標成已印而沒印到（review N4，見 REPORT）。
   */
  const printCards = async () => {
    const path = `/print/cards?year=${year}&${lightQuery}${unprintedOnly ? '&unprinted=true' : ''}`
    if (!asPdf) {
      await open(path)
      return
    }
    setDownloadedCards(null)
    setError('')
    let cards: PrintedCard[] = []
    const before = async () => { cards = printedCardsOf((await printApi.cardsByYear(selection, year, unprintedOnly)).cards) }
    if (await pdf.download(path, before)) setDownloadedCards(cards)
  }

  return (
    <Page width="narrow" title="列印" description="列印頁在新分頁開啟，按右上角「列印」或 Ctrl+P，也可以「下載 PDF」。">
      <ErrorAlert>{error}</ErrorAlert>
      {downloadedCards && (
        <Alert variant="success">
          <AlertDescription className="flex flex-wrap items-center gap-3 text-success-foreground">
            {pdfDevice() === 'ios' ? `已在新分頁開啟 ${downloadedCards.length} 張安燈卡的 PDF，確認 PDF 正常、印好後再按標記。` : `已下載 ${downloadedCards.length} 張安燈卡的 PDF，印好後再按標記。`}
            <MarkPrintedButton cards={downloadedCards} onError={setError} />
          </AlertDescription>
        </Alert>
      )}
      <Card size="sm">
        <CardContent className="flex flex-row flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-3">
            <Switch id="as-pdf" checked={asPdf} onCheckedChange={setAsPdf} />
            <Label htmlFor="as-pdf">下載 PDF 檔，不開列印頁</Label>
          </div>
          <span className="text-sm text-muted-foreground" role="status">
            {pdf.busy ? pdf.notice ?? '伺服器轉檔中，請稍候…' : asPdf && pdf.notice ? pdf.notice : '由伺服器用 Chrome 轉檔，版面與瀏覽器列印相同；拿來存檔或傳給廟方。'}
          </span>
        </CardContent>
      </Card>

      <Section icon={<CopyPlusIcon className="size-4" />} title="補印"
        description="整年印完以後陸續來登記的人：安燈卡、八卦小卡、文疏、疏文、頌經名冊一次補印還沒印過的，名冊接續原本的序號；也能用登記日期或戶號找人重印。">
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild><Link to="/print/reprint">開補印頁</Link></Button>
          {unprinted && (
            <span className="text-sm text-muted-foreground" data-unprinted-summary="">
              民國 {unprinted.rocYear} 年還沒印：{unprinted.kinds.map((k) => `${k.label} ${k.unprinted} ${k.unit}`).join('、')}
              {unprinted.withdrawals.length > 0 && `；有 ${unprinted.withdrawals.length} 張取消了但已印過，要抽掉`}
            </span>
          )}
        </div>
      </Section>

      <Section icon={<IdCardIcon className="size-4" />} title="安燈卡與疏文"
        description="印好後在列印頁按「已印好，標記這批」，下次就只會印之後新來的。印壞要重印就取消勾選；單戶補印到戶頁按「印本戶安燈卡」。疏文不受影響，照樣印整年。">
        <div className="flex flex-wrap items-end gap-3">
          <YearSelect id="cards-year" years={years} value={year} onChange={setYear} />
          <Field className="w-auto gap-1.5">
            <FieldLabel htmlFor="cards-light" className="text-xs text-muted-foreground">燈種</FieldLabel>
            <Select value={light} onValueChange={setLight}>
              <SelectTrigger id="cards-light" className="w-40"><SelectValue placeholder="載入中…" /></SelectTrigger>
              <SelectContent>
                {general.map((t) => <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>)}
                {hasBagua && <SelectItem value="BAGUA">八卦轉運斗</SelectItem>}
              </SelectContent>
            </Select>
          </Field>
          <Button type="button" disabled={light === '' || pdf.busy} onClick={printCards}>安燈卡</Button>
          <Button type="button" disabled={light === '' || pdf.busy} onClick={() => open(`/print/name-list?year=${year}&${lightQuery}${petitionYearQuery()}`)}>疏文</Button>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="unprinted" checked={unprintedOnly} onCheckedChange={(c) => setUnprintedOnly(c === true)} />
          <Label htmlFor="unprinted" className="font-normal">安燈卡只印還沒印過的</Label>
        </div>
      </Section>

      <Section icon={<FileTextIcon className="size-4" />} title="申報單"
        description="印給信眾勾選的表單，一戶從新的一頁開始，範圍只決定印哪些戶，選到的戶印全戶在籍成員、依成員住址分區塊。選哪一年的安燈資料為底，通常是去年；「有安光明、文昌、太歲的戶」不算只安八卦斗的戶，八卦轉運斗是該年有安八卦斗的戶。">
        <div className="flex flex-wrap items-end gap-3">
          <YearSelect id="form-year" years={years} value={formYear} onChange={setFormYear} />
          <Button type="button" disabled={pdf.busy} onClick={() => open(`/print/application-form?scope=LIT&year=${formYear}${formOptions}`)}>申報單（該年有安光明／文昌／太歲的戶）</Button>
          <Button type="button" variant="outline" disabled={pdf.busy} onClick={() => open(`/print/application-form?scope=ALL&year=${formYear}${formOptions}`)}>申報單（全部的人）</Button>
          <Button type="button" disabled={pdf.busy} onClick={() => open(`/print/application-form?scope=BAGUA&year=${formYear}${scannable ? '&scannable=1' : ''}`)}>八卦轉運斗（該年有安八卦斗的戶）</Button>
        </div>
        <div className="flex items-start gap-2">
          <Checkbox id="scannable" checked={scannable} onCheckedChange={(c) => setScannable(c === true)} className="mt-0.5" />
          <Label htmlFor="scannable" className="flex flex-col items-start gap-0.5 font-normal">
            <span>印可掃描版（四角對位方塊、右上角 QR；申報單每戶最後留新成員空白列）</span>
            <span className="text-xs text-muted-foreground">收回來可以用掃描器整疊掃成 PDF，到「掃描匯入」一次匯入。八卦轉運斗單只加方塊和 QR，照舊寫斗型編號，確認時看圖選。取消勾選就印跟舊系統一樣的版面。</span>
          </Label>
        </div>
        <div className="flex items-start gap-2">
          <Checkbox id="form-hints" checked={hints} onCheckedChange={(c) => setHints(c === true)} className="mt-0.5" />
          <Label htmlFor="form-hints" className="flex flex-col items-start gap-0.5 font-normal">
            <span>申報單印提示小字（去年安了哪些燈、今年犯太歲建議安太歲）</span>
            <span className="text-xs text-muted-foreground">淡灰小字印在每一列生辰的右邊，不影響掃描。八卦轉運斗單不印。</span>
          </Label>
        </div>
      </Section>

      <WenshuSection icon={<ScrollTextIcon className="size-4" />} years={years} busy={pdf.busy} open={open} />

      <BaguaCardSection icon={<SquareIcon className="size-4" />} years={years} busy={pdf.busy} open={open} />

      <Section icon={<BookOpenTextIcon className="size-4" />} title="頌經名冊"
        description="錄頌經時師父照著念的名冊，照廟方原本的 Excel 範本：光明、文昌、太歲、八卦各一份，每份從 1 編號、從新的一頁開始，A4 橫印大字、一頁 9 人。依姓氏筆畫排序（同姓排在一起、複姓算一個姓），比較好念；八卦斗安幾盞都只列一次；生辰哪一格沒有就印「吉」（吉年、吉月、吉日、吉時生）。">
        <div className="flex flex-wrap items-end gap-3">
          <YearSelect id="chant-year" years={years} value={chantYear} onChange={setChantYear} />
          <Button type="button" disabled={pdf.busy} onClick={() => open(`/print/chant-list?year=${chantYear}`)}>全部四種</Button>
          {general.map((t) => (
            <Button key={t.id} type="button" variant="outline" disabled={pdf.busy} onClick={() => open(`/print/chant-list?year=${chantYear}&sheet=${t.id}`)}>{t.shortName}</Button>
          ))}
          {hasBagua && <Button type="button" variant="outline" disabled={pdf.busy} onClick={() => open(`/print/chant-list?year=${chantYear}&sheet=BAGUA`)}>八卦</Button>}
        </div>
      </Section>

      <Section icon={<TagIcon className="size-4" />} title="帖子寄送標籤"
        description={<><Link to="/mailing" className="text-primary underline-offset-4 hover:underline">帖子名單</Link>裡標為寄送的收件人，依郵遞區號排序；A4 標籤紙一頁 18 張（2×9，105×33mm，照廟方原本的 Word 範本），連到戶的列印戶長與戶地址。</>}>
        <div><Button type="button" disabled={pdf.busy} onClick={() => open('/print/labels')}>帖子標籤</Button></div>
      </Section>

      <Card size="sm" className="text-sm text-muted-foreground">
        <CardContent className="flex flex-col gap-2">
          <p>安燈卡 A4 直印一頁 21 張；疏文 A4 橫印、一戶一張（超過 10 人接下一張）；申報單 A4 直印、一戶從新的一頁開始；制星補運文疏 A4 橫印直書、一人一張；八卦小卡 A4 直印一頁 18 張，裁成 5.8×4.5 公分；頌經名冊 A4 橫印一頁 9 人。</p>
          <p>列印對話框請關閉「頁首和頁尾」、邊界選「預設」、縮放 100%。單戶安燈卡從戶頁「印本戶安燈卡」或存檔後綠色橫幅的「列印本單安燈卡」列印，八卦小卡也一樣（「印本戶八卦小卡」「列印本單八卦小卡」）。</p>
        </CardContent>
      </Card>
    </Page>
  )
}
