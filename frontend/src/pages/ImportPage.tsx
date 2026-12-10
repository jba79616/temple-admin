import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronRightIcon } from 'lucide-react'
import { toast } from 'sonner'
import { admin } from '@/api'
import type { LegacyImportReport, LegacyIssueKind, MailingImportReport, MailingIssueKind } from '@/api/types'
import { useConfirm } from '@/components/confirm'
import { ErrorAlert, Page } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { LEGACY_ISSUE, MAILING_ISSUE } from '@/lib/labels'

const ISSUE_ORDER: LegacyIssueKind[] = ['ADDRESS', 'DISTRICT', 'HEAD', 'BIRTH', 'PERSON', 'ORDER']

function Stat({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-muted/30 p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-2xl font-bold tabular-nums">{value.toLocaleString()}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  )
}

/** 可展開的「需要人工看的項目」一組：標題寫幾筆，展開是表格。 */
function IssueGroup({ title, columns, rows }: { title: string; columns: [string, string, string]; rows: [ReactNode, ReactNode, ReactNode][] }) {
  if (rows.length === 0) return null
  return (
    <Collapsible asChild>
      <Card className="gap-0 py-0">
        <CollapsibleTrigger className="group flex w-full items-center gap-2 px-4 py-3 text-left font-semibold">
          <ChevronRightIcon className="size-4 transition-transform group-data-[state=open]:rotate-90" />{title}<span className="font-normal text-muted-foreground">· {rows.length} 筆</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <Table className="border-t">
            <TableHeader className="bg-muted/50"><TableRow className="hover:bg-transparent">
              <TableHead className="w-20 text-xs">{columns[0]}</TableHead><TableHead className="w-32 text-xs">{columns[1]}</TableHead><TableHead className="text-xs">{columns[2]}</TableHead>
            </TableRow></TableHeader>
            <TableBody>{rows.map((r, idx) => <TableRow key={idx}><TableCell>{r[0]}</TableCell><TableCell>{r[1]}</TableCell><TableCell className="whitespace-normal">{r[2]}</TableCell></TableRow>)}</TableBody>
          </Table>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}

const LEGACY_COLUMNS: [string, string, string] = ['戶號', '姓名', '說明']
const MAILING_COLUMNS: [string, string, string] = ['第幾列', '姓名', '說明']

function IssuesHeading({ count }: { count: number }) {
  return (
    <>
      <h2 className="mt-2 text-lg font-semibold">需要人工看的項目 <span className="text-sm font-normal text-muted-foreground">· 共 {count} 筆</span></h2>
      {count === 0 && <Alert variant="success"><AlertDescription>沒有需要人工處理的項目</AlertDescription></Alert>}
    </>
  )
}

function ReportView({ report }: { report: LegacyImportReport }) {
  const c = report.counts
  return (
    <>
      <Card>
        <CardHeader><CardTitle className="text-base">{report.committed ? '匯入結果' : '預覽結果（尚未寫入）'}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <Stat label="舊資料人數" value={c.people} sub={`含舊系統已刪除 ${c.deleted} 人，匯成軟刪除`} />
          <Stat label="戶" value={c.households} sub={`新建 ${c.householdsCreated} · 更新 ${c.householdsUpdated}`} />
          <Stat label="成員" value={c.membersCreated + c.membersUpdated} sub={`新建 ${c.membersCreated} · 更新 ${c.membersUpdated}`} />
          <Stat label="匯入單" value={c.orders} sub={`明細 ${c.items} 筆（含已刪除成員 ${c.deletedItems} 筆）· 收款 ${c.payments} 筆`} />
          <Stat label="地址拆成三段" value={c.addressesSplit} sub={`缺鄉鎮市區 ${c.addressesPartial} · 拆不開 ${c.addressesUnparsed}`} />
          <Stat label="已存在而略過的安燈紀錄" value={c.recordsExisting} sub="重跑時不會重複建單" />
        </CardContent>
      </Card>
      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4"><CardTitle>歷年安燈人數（舊資料勾選數）</CardTitle></CardHeader>
        <Table>
          <TableHeader className="bg-muted/50"><TableRow className="hover:bg-transparent">
            <TableHead className="text-xs">民國</TableHead>{['光明燈', '文昌燈', '太歲燈', '八卦轉運斗'].map((h) => <TableHead key={h} className="text-right text-xs">{h}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>
            {report.years.map((y) => (
              <TableRow key={y.year}>
                <TableCell>{y.rocYear} 年<span className="text-xs text-muted-foreground">（{y.year}）</span></TableCell>
                {[y.guangming, y.wenchang, y.taisui, y.bagua].map((n, i) => <TableCell key={i} className="text-right">{n.toLocaleString()}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <IssuesHeading count={report.issues.length} />
      {ISSUE_ORDER.map((kind) => (
        <IssueGroup key={kind} title={LEGACY_ISSUE[kind]} columns={LEGACY_COLUMNS}
          rows={report.issues.filter((i) => i.kind === kind).map((i) => [i.householdNumber ?? '—', i.name ?? '—', i.detail])} />
      ))}
    </>
  )
}

const MAILING_ISSUE_ORDER: MailingIssueKind[] = ['HOUSEHOLD', 'REQUIRED', 'TOO_LONG', 'ZIP', 'DUPLICATE']

function MailingReportView({ report }: { report: MailingImportReport }) {
  return (
    <>
      <Card>
        <CardHeader><CardTitle className="text-base">{report.committed ? '帖子名單匯入結果' : '帖子名單預覽結果（尚未寫入）'}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-4">
          <Stat label="資料列" value={report.rows} sub="不含空白列" />
          <Stat label="連到戶" value={report.linked} sub="有戶號的列，寄給戶長、用戶地址" />
          <Stat label="獨立收件人" value={report.standalone} sub="沒戶號的列，用名單上的姓名地址" />
          <Stat label="略過" value={report.skipped} sub="重複、找不到戶、缺姓名地址、欄位太長" />
        </CardContent>
      </Card>
      <IssuesHeading count={report.issues.length} />
      {MAILING_ISSUE_ORDER.map((kind) => (
        <IssueGroup key={kind} title={MAILING_ISSUE[kind]} columns={MAILING_COLUMNS}
          rows={report.issues.filter((i) => i.kind === kind).map((i) => [i.line, i.name ?? '—', i.detail])} />
      ))}
    </>
  )
}

/** 選檔 → 預覽（跑完整流程後還原）→ 看過報表才能正式匯入；兩種匯入共用。 */
function useImport<R extends { committed: boolean }>(request: (file: File, commit: boolean) => Promise<R>, confirmText: { title: string; description: string }) {
  const confirm = useConfirm()
  const [file, setFile] = useState<File | null>(null)
  const [previewed, setPreviewed] = useState<File | null>(null)
  const [report, setReport] = useState<R | null>(null)
  const [busy, setBusy] = useState<'preview' | 'commit' | null>(null)
  const [error, setError] = useState('')

  async function run(commit: boolean) {
    if (!file) return
    if (commit && !(await confirm({ ...confirmText, confirmText: '正式匯入' }))) return
    setBusy(commit ? 'commit' : 'preview')
    setError('')
    try {
      const result = await request(file, commit)
      setReport(result)
      setPreviewed(commit ? null : file)
      if (commit) toast.success('匯入完成')
    } catch (e) {
      setReport(null)
      setError(e instanceof Error ? e.message : '匯入失敗')
    } finally {
      setBusy(null)
    }
  }

  const choose = (f: File | null) => { setFile(f); setPreviewed(null); setReport(null); setError('') }
  return { file, choose, report, busy, error, run, canCommit: !!file && previewed === file && !busy }
}

function FilePicker({ id, accept, imp }: { id: string; accept: string; imp: ReturnType<typeof useImport<{ committed: boolean }>> }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Input id={id} className="max-w-sm" type="file" accept={accept} disabled={!!imp.busy} onChange={(e) => imp.choose(e.target.files?.[0] ?? null)} />
      <Button type="button" variant="outline" disabled={!imp.file || !!imp.busy} onClick={() => imp.run(false)}>{imp.busy === 'preview' && <Spinner />}{imp.busy === 'preview' ? '預覽中…' : '預覽'}</Button>
      <Button type="button" disabled={!imp.canCommit} onClick={() => imp.run(true)}>{imp.busy === 'commit' && <Spinner />}{imp.busy === 'commit' ? '匯入中…' : '正式匯入'}</Button>
    </div>
  )
}

function MailingImportSection() {
  const imp = useImport(admin.mailingImport, { title: '確定要正式匯入帖子名單？', description: '已在名單的戶與同名同地址的收件人會略過，不會覆寫。' })
  return (
    <>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">帖子名單匯入</CardTitle>
          <CardDescription>
            上傳 CSV（Excel 另存「CSV UTF-8」，Big5 也可）。第一列是欄名：<b>戶號</b>（有就連到戶，寄給戶長、用戶地址）、<b>姓名</b>、<b>地址</b>（沒戶號時必填）、<b>郵遞區號</b>、<b>收件人</b>（連到戶但不寄給戶長時填）、<b>備註</b>、<b>來源</b>。
            同一戶只會有一筆、同名同地址只留一筆，重跑不會重複。
          </CardDescription>
        </CardHeader>
        <CardContent><FilePicker id="mailing-file" accept=".csv,text/csv,text/plain" imp={imp} /></CardContent>
      </Card>
      <ErrorAlert>{imp.error}</ErrorAlert>
      {imp.report?.committed && (
        <Alert variant="success"><AlertDescription className="flex flex-wrap items-center gap-3 text-success-foreground">帖子名單已匯入。<Button asChild size="sm" variant="outline"><Link to="/mailing">看帖子名單</Link></Button></AlertDescription></Alert>
      )}
      {imp.report && <MailingReportView report={imp.report} />}
    </>
  )
}

export default function ImportPage() {
  const imp = useImport(admin.legacyImport, {
    title: '確定要正式匯入？',
    description: '會建立戶、成員、歷年匯入單與安燈紀錄，匯入單不能作廢。\n若之前已匯入過，同一筆舊資料 id 的戶與成員會被舊系統的內容覆寫，在新系統改過的地址、電話、生辰會被蓋掉。',
  })
  return (
    <Page width="narrow" title="舊資料匯入" description="舊系統的 mysqldump 與帖子名單 CSV；都先預覽再正式匯入。">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">舊系統資料</CardTitle>
          <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {['選擇舊系統的 mysqldump 檔（.sql，UTF-8）', '先「預覽」：整個流程會跑一遍再還原，不會留下資料', '看完報表沒問題再「正式匯入」'].map((t, i) => (
              <li key={t} className="flex items-center gap-2"><span className="flex size-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">{i + 1}</span>{t}</li>
            ))}
          </ol>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <FilePicker id="legacy-file" accept=".sql,text/plain,application/sql" imp={imp} />
          <p className="text-sm text-muted-foreground">
            戶號沿用舊系統；每戶每年一張「匯入」單，以匯入收款結清、不進日結；八卦轉運斗舊資料沒有分型，掛在停用的「八卦轉運斗（舊資料）」。
            重跑會依舊資料 id 用舊系統內容覆寫戶與成員（新系統改過的會被蓋掉），已存在的安燈紀錄不重複建單。
          </p>
        </CardContent>
      </Card>
      <ErrorAlert>{imp.error}</ErrorAlert>
      {imp.report?.committed && (
        <Alert variant="success">
          <AlertDescription className="flex flex-wrap items-center gap-3 text-success-foreground">
            已匯入完成。<Button asChild size="sm" variant="outline"><Link to="/registry">看戶籍清單</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/light-types">看燈種</Link></Button>
          </AlertDescription>
        </Alert>
      )}
      {imp.report && <ReportView report={imp.report} />}
      <MailingImportSection />
    </Page>
  )
}
