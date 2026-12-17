import { useCallback, useEffect, useState } from 'react'
import { DownloadIcon } from 'lucide-react'
import { chant } from '@/api'
import type { ChantSlot, ChantYear } from '@/api/types'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/lib/auth'
import { jobRunning } from '@/lib/chant'
import { useConfig } from '@/lib/config'
import { rocYear } from '@/lib/roc'
import { ExportStatus } from './chant/JobPanel'
import SlotCard from './chant/SlotCard'

/** 背景工作進行中、或還有試聽檔在準備時，每 1.5 秒重新讀一次（進度、試聽檔都從同一個 API 來）。沒有 ffmpeg 時試聽檔永遠不會好，不等。 */
const POLL_MS = 1500

export function needsPolling(data: ChantYear | null): boolean {
  if (!data) return false
  return data.exports.some(jobRunning) || data.slots.some((s) => jobRunning(s.lastExport) || jobRunning(s.lastSeams)
    || (data.ffmpeg !== null && [s.intro, s.outro, ...s.segments.map((x) => x.asset)].some((a) => a !== null && !a.previewReady && !a.missing)))
}

/**
 * 頌經錄音：選年度，每種燈一張卡片（照燈種排序，八卦轉運斗合成一張）。上傳錄音 → 自動排序 → 剪輯 → 音量統一 → 匯出 MP3。
 * 音檔處理都在後端（ffmpeg），這頁只負責上傳、選設定、播放與下載。
 */
export default function ChantPage() {
  const { me } = useAuth()
  const { currentYear } = useConfig()
  const [year, setYear] = useState(currentYear)
  const [data, setData] = useState<ChantYear | null>(null)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [numeric, setNumeric] = useState(false)
  const [starting, setStarting] = useState(false)

  useEffect(() => { setYear(currentYear) }, [currentYear])

  const load = useCallback(async () => {
    try {
      const next = await chant.year(year)
      setData(next)
      setLoadError('')
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '讀取失敗')
    }
  }, [year])

  useEffect(() => { setData(null); void load() }, [load])

  const polling = needsPolling(data)
  useEffect(() => {
    if (!polling) return
    const t = setInterval(() => { void load() }, POLL_MS)
    return () => clearInterval(t)
  }, [polling, load])

  const replaceSlot = (slot: ChantSlot) =>
    setData((d) => (d ? { ...d, slots: d.slots.map((s) => (s.slot === slot.slot ? { ...slot, lastExport: slot.lastExport ?? s.lastExport } : s)) } : d))

  const exportAll = async () => {
    setStarting(true)
    setError('')
    try {
      await chant.exportAll(year, numeric)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '匯出失敗')
    } finally {
      setStarting(false)
    }
  }

  if (!data || data.year !== year) return <PageLoading error={loadError} width="narrow" />
  const years = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2]
  const latestAll = data.exports.find((j) => j.allLamps)
  const hasRecordings = data.slots.some((s) => s.segments.length > 0)

  return (
    <Page width="narrow" title={`民國 ${rocYear(year)} 年　頌經錄音`}
      description="上傳錄音筆的檔案，系統自動排順序、統一音量、接上片頭片尾，匯出 MP3 拷到隨身碟。剪輯不會改到原始錄音。"
      actions={
        <Field className="w-auto gap-1">
          <FieldLabel htmlFor="chant-year" className="sr-only">年度</FieldLabel>
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger id="chant-year" className="w-36" aria-label="年度"><SelectValue /></SelectTrigger>
            <SelectContent>
              {years.map((y) => <SelectItem key={y} value={String(y)}>民國 {rocYear(y)} 年{y === currentYear ? '（目前）' : ''}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
      }>
      {data.storageProblem && <ErrorAlert>{data.storageProblem}</ErrorAlert>}
      {!data.ffmpeg && <ErrorAlert>伺服器找不到 ffmpeg，無法處理音檔。請管理者確認 Docker 映像已安裝 ffmpeg（不用 Docker 時：brew install ffmpeg）。</ErrorAlert>}
      <ErrorAlert>{error}</ErrorAlert>

      <Card size="sm">
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" disabled={starting || !hasRecordings || jobRunning(latestAll)} onClick={exportAll}>
              {starting || jobRunning(latestAll) ? <Spinner /> : <DownloadIcon />}全部燈種一起匯出 MP3
            </Button>
            <div className="flex items-center gap-2">
              <Switch id="chant-numeric" checked={numeric} onCheckedChange={setNumeric} />
              <Label htmlFor="chant-numeric">純數字檔名（001.mp3）</Label>
            </div>
          </div>
          {numeric && (
            <Alert>
              <AlertDescription>
                給不認中文檔名的舊音響用。有些音響照檔案拷進隨身碟的先後播放，請照 001、002… 的順序一個一個拷進去。
              </AlertDescription>
            </Alert>
          )}
          {latestAll && <ExportStatus job={latestAll} label="全部燈種" />}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4">
        {data.slots.map((slot) => (
          <SlotCard key={slot.slot} year={year} slot={slot} isAdmin={me?.role === 'ADMIN'} numericNames={numeric}
            onSlot={replaceSlot} onJobStarted={() => { void load() }} onError={setError} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">音檔存在伺服器的 {data.audioDir}，請跟資料庫一起備份。</p>
    </Page>
  )
}
