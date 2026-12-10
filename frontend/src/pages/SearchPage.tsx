import { useEffect, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { PlusIcon, PrinterIcon, SearchIcon, WalletIcon } from 'lucide-react'
import { closings, households } from '@/api'
import type { DayStatus, HouseholdSummary } from '@/api/types'
import { money, rocDate } from '@/lib/roc'
import { summaryAddress } from '@/components/HouseholdSearchBox'
import { ErrorAlert, Page } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const STEPS = ['找到戶，點戶長姓名進去', '點成員的燈種按鈕：安燈或取消', '存檔並收款，印安燈卡']

export default function SearchPage() {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<{ q: string; rows: HouseholdSummary[] } | null>(null)
  const [today, setToday] = useState<DayStatus | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const idle = q.trim() === ''

  useEffect(() => { closings.status().then(setToday).catch(() => setToday(null)) }, [])

  useEffect(() => {
    let stale = false
    const handle = setTimeout(() => {
      households.search(q)
        .then((rows) => { if (!stale) { setResults({ q, rows }); setError('') } })
        .catch((e) => { if (!stale) setError(e.message) })
    }, 150)
    return () => { stale = true; clearTimeout(handle) }
  }, [q])

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || idle || e.nativeEvent.isComposing) return
    if (results?.q === q) {
      openFirst(results.rows)
      return
    }
    households.search(q).then((rows) => { setResults({ q, rows }); openFirst(rows) }).catch((err) => setError(err.message))
  }

  function openFirst(rows: HouseholdSummary[]) {
    if (rows.length > 0) navigate(`/households/${rows[0].id}`)
  }

  const rows = results?.rows ?? []

  return (
    <Page width="narrow">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg"><label htmlFor="q">安燈、改資料、看紀錄：先找這一戶</label></CardTitle>
          <CardDescription>
            鍵盤：任何畫面按 <Kbd>/</Kbd> 跳回搜尋，<Kbd>Enter</Kbd> 開啟第一筆。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <InputGroup className="h-12 bg-background">
            <InputGroupAddon><SearchIcon className="size-5!" /></InputGroupAddon>
            <InputGroupInput id="q" type="search" className="text-lg md:text-lg" placeholder="戶長或成員姓名、地址片段（例如「新庄88」）、電話、戶號"
              value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} autoComplete="off" autoFocus />
          </InputGroup>
          <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-2">
                <span className="flex size-5 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">{i + 1}</span>{s}
              </li>
            ))}
          </ol>
          <ErrorAlert>{error}</ErrorAlert>
        </CardContent>
      </Card>

      {idle && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card size="sm">
            <CardHeader><CardTitle>今天{today ? ` ${rocDate(today.date)}` : ''}</CardTitle></CardHeader>
            <CardContent>
              {today ? (
                <dl className="divide-y text-sm">
                  <div className="flex justify-between py-2"><dt>{today.closed ? '今日收款' : '未日結收款'}</dt><dd className="tabular-nums">{today.payments} 筆</dd></div>
                  <div className="flex justify-between py-2"><dt>現金合計</dt><dd className="font-semibold tabular-nums">{money(today.systemCash)}</dd></div>
                  <div className="flex items-center justify-between py-2"><dt>日結</dt><dd>{today.closed ? <Badge variant="success">已日結</Badge> : <Badge variant="info">尚未日結</Badge>}</dd></div>
                </dl>
              ) : <p className="text-sm text-muted-foreground">讀取中…</p>}
            </CardContent>
            <CardFooter className="gap-2">
              <Button asChild variant="outline"><Link to="/closing"><WalletIcon />去日結</Link></Button>
              <Button asChild variant="outline"><Link to="/print"><PrinterIcon />去列印</Link></Button>
            </CardFooter>
          </Card>
          <Card size="sm">
            <CardHeader>
              <CardTitle>第一次來的信眾</CardTitle>
              <CardDescription>先建一戶：填地址電話和全戶成員（第一位自動設為戶長），建好直接進戶頁安燈。</CardDescription>
            </CardHeader>
            <CardFooter className="mt-auto"><Button asChild><Link to="/households/new"><PlusIcon />新增戶</Link></Button></CardFooter>
          </Card>
        </div>
      )}

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>{idle ? '戶號最前的 50 戶' : `符合「${q.trim()}」的戶`}</CardTitle>
          <CardDescription>{idle ? '其他戶請輸入姓名、地址、電話或戶號搜尋' : '點戶長姓名進戶頁'}</CardDescription>
        </CardHeader>
        <Table className="min-w-[680px]">
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              {['戶號', '戶長', '地址', '成員', '今年已安', '電話'].map((h) => <TableHead key={h} className="text-xs text-muted-foreground">{h}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((h) => (
              <TableRow key={h.id}>
                <TableCell className="text-muted-foreground">{h.householdNumber}</TableCell>
                <TableCell><Link to={`/households/${h.id}`} className="text-base font-semibold text-primary hover:underline">{h.headName ?? '（無戶長）'}</Link></TableCell>
                <TableCell className="whitespace-normal">
                  {summaryAddress(h) || '—'}
                  {h.matchNote && <div className="text-xs text-muted-foreground">{h.matchNote}</div>}
                </TableCell>
                <TableCell>{h.memberCount} 人</TableCell>
                <TableCell>{h.lanternCount} 盞</TableCell>
                <TableCell className="text-muted-foreground">{h.phone ?? '—'}</TableCell>
              </TableRow>
            ))}
            {results && rows.length === 0 && (
              <TableRow className="hover:bg-transparent"><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">找不到符合的戶</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      {!idle && <div><Button asChild variant="outline"><Link to="/households/new"><PlusIcon />找不到這一戶？新增戶</Link></Button></div>}
    </Page>
  )
}
