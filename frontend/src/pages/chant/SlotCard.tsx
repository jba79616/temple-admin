import { lazy, Suspense, useRef, useState } from 'react'
import {
  ArrowDownIcon, ArrowUpIcon, AudioLinesIcon, DownloadIcon, ListRestartIcon, PauseIcon, PlayIcon, ScissorsIcon, Trash2Icon, XIcon,
} from 'lucide-react'
import { chant } from '@/api'
import type { ChantAsset, ChantSegment, ChantSettings, ChantSlot, JoinMode } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { useConfirm } from '@/components/confirm'
import { formatDuration, formatSize, isEmptyEdit, jobRunning, looksUploaded, moveItem, parseSeconds, recordedLabel, secondsText } from '@/lib/chant'
import { DropZone, UploadList, useUploadQueue } from './UploadZone'
import { ExportStatus, SeamsPlayer } from './JobPanel'

// 波形編輯器（wavesurfer.js）只有按「剪輯」才下載
const SegmentEditor = lazy(() => import('./SegmentEditor'))

const JOIN_LABEL: Record<JoinMode, string> = { GAP: '間隔＋淡入淡出', CROSSFADE: '交叉淡化' }

interface Props {
  year: number
  slot: ChantSlot
  isAdmin: boolean
  numericNames: boolean
  onSlot: (slot: ChantSlot) => void
  onJobStarted: () => void
  onError: (message: string) => void
}

/** 一種燈一張卡片：片頭、各段、片尾、上傳、段間接法、試聽接縫、匯出。 */
export default function SlotCard({ year, slot, isAdmin, numericNames, onSlot, onJobStarted, onError }: Props) {
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState<number | null>(null)
  const [editing, setEditing] = useState<ChantSegment | null>(null)
  const uploads = useUploadQueue(async (file, onProgress) => {
    const result = await chant.upload(year, slot.slot, file, onProgress)
    onSlot(result.slot)
    return result.duplicate || result.notice ? result.notice : null
  })

  const run = async (action: () => Promise<ChantSlot | void>) => {
    setBusy(true)
    onError('')
    try {
      const next = await action()
      if (next) onSlot(next)
    } catch (e) {
      onError(e instanceof Error ? e.message : '操作失敗')
    } finally {
      setBusy(false)
    }
  }

  const upload = async (files: File[]) => {
    const dup = files.map((f) => ({ f, seg: looksUploaded(f, slot.segments) })).filter((x) => x.seg)
    if (dup.length > 0) {
      const ok = await confirm({
        title: '這些檔案好像已經上傳過了',
        description: `${dup.map((d) => `「${d.f.name}」`).join('、')}跟現有的段落檔名、大小都一樣。還是要上傳嗎？（真的是同一個檔，系統會自動略過）`,
        confirmText: '還是上傳',
      })
      if (!ok) return
    }
    void uploads.start(files)
  }

  const move = (index: number, delta: -1 | 1) =>
    run(() => chant.reorder(year, slot.slot, slot.version, moveItem(slot.segments.map((s) => s.id), index, delta)))

  const remove = async (seg: ChantSegment, n: number) => {
    const ok = await confirm({
      title: `刪除第 ${n} 段「${seg.asset.filename}」？`,
      description: '原始錄音沒有其他年度或燈種在用時，會連檔案一起刪除，無法復原。',
      confirmText: '刪除', destructive: true,
    })
    if (ok) await run(() => chant.remove(seg.id, slot.version))
  }

  const exportSlot = () => run(async () => { await chant.exportSlot(year, slot.slot, numericNames); onJobStarted() })
  const seams = () => run(async () => { await chant.seams(year, slot.slot); onJobStarted() })
  const pieces = slot.segments.length + (slot.intro ? 1 : 0) + (slot.outro ? 1 : 0)
  const exporting = jobRunning(slot.lastExport)

  return (
    <Card size="sm" data-testid={`slot-${slot.slot}`} aria-label={slot.name}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="text-muted-foreground">{String(slot.number).padStart(2, '0')}</span>{slot.name}
        </CardTitle>
        <CardDescription>
          {slot.segments.length === 0 ? '還沒有錄音' : `${slot.segments.length} 段 · 總長約 ${formatDuration(slot.totalMs)}`}
        </CardDescription>
        <CardAction className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy || pieces < 2 || jobRunning(slot.lastSeams)} onClick={seams}>
            <AudioLinesIcon />試聽接縫
          </Button>
          <Button type="button" size="sm" disabled={busy || slot.segments.length === 0 || exporting} onClick={exportSlot}>
            {exporting ? <Spinner /> : <DownloadIcon />}匯出這一燈
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <PartRow label="片頭" part="intro" asset={slot.intro} year={year} slot={slot} busy={busy} onSlot={onSlot} onError={onError}
          playing={playing} setPlaying={setPlaying} />
        {slot.segments.length > 0 && (
          <ol className="flex flex-col divide-y rounded-lg border" aria-label={`${slot.name}的錄音`}>
            {slot.segments.map((seg, i) => (
              <SegmentRow key={seg.id} seg={seg} n={i + 1} last={i === slot.segments.length - 1} year={year} busy={busy} isAdmin={isAdmin}
                playing={playing === seg.asset.id} onPlay={() => setPlaying(playing === seg.asset.id ? null : seg.asset.id)}
                onMove={(d) => move(i, d)} onEdit={() => setEditing(seg)} onRemove={() => remove(seg, i + 1)} />
            ))}
          </ol>
        )}
        <PartRow label="片尾" part="outro" asset={slot.outro} year={year} slot={slot} busy={busy} onSlot={onSlot} onError={onError}
          playing={playing} setPlaying={setPlaying} />
        <DropZone onFiles={upload} disabled={uploads.busy}>
          <UploadList items={uploads.items} />
        </DropZone>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <JoinSettings slot={slot} busy={busy} onSave={(s) => run(() => chant.settings(year, slot.slot, slot.version, s))} />
          {slot.manualOrder && slot.segments.length > 1 && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => run(() => chant.autoOrder(year, slot.slot, slot.version))}>
              <ListRestartIcon />改回自動排序
            </Button>
          )}
        </div>
        {slot.lastSeams && <SeamsPlayer job={slot.lastSeams} />}
        {slot.lastExport && <ExportStatus job={slot.lastExport} slot={slot.slot} />}
      </CardContent>
      {editing && (
        <Suspense fallback={null}>
          <SegmentEditor segment={editing} slot={slot}
            onClose={() => setEditing(null)}
            onSaved={(next) => { onSlot(next); setEditing(null) }} />
        </Suspense>
      )}
    </Card>
  )
}

function assetLine(a: ChantAsset, year: number): string {
  return [recordedLabel(a.recordedAt, year), formatDuration(a.durationMs), formatSize(a.sizeBytes)].filter(Boolean).join(' · ')
}

function AssetBadges({ asset }: { asset: ChantAsset }) {
  if (asset.missing) return <Badge variant="destructive">檔案遺失</Badge>
  if (!asset.previewReady) return <Badge variant="secondary">試聽檔準備中</Badge>
  return null
}

function SegmentRow({ seg, n, last, year, busy, isAdmin, playing, onPlay, onMove, onEdit, onRemove }: {
  seg: ChantSegment; n: number; last: boolean; year: number; busy: boolean; isAdmin: boolean; playing: boolean
  onPlay: () => void; onMove: (d: -1 | 1) => void; onEdit: () => void; onRemove: () => void
}) {
  const a = seg.asset
  const edited = !isEmptyEdit(seg.edit)
  return (
    <li className="flex flex-col gap-2 p-2.5" data-testid="segment">
      {/* 手機上按鈕排到第二行，檔名與錄音時間才看得清楚 */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 flex-1 items-baseline gap-3">
          <span className="w-6 shrink-0 text-right font-medium tabular-nums">{n}.</span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="break-all font-medium" data-testid="segment-name">{a.filename}</span>
              {edited && <Badge variant="outline">已剪輯 · 剩 {formatDuration(seg.editedMs)}</Badge>}
              <AssetBadges asset={a} />
            </span>
            <span className="text-xs text-muted-foreground">{assetLine(a, year)}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          <Button type="button" size="icon-sm" variant="ghost" aria-label={playing ? `停止試聽第 ${n} 段` : `試聽第 ${n} 段`}
            disabled={!a.previewReady} onClick={onPlay}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`剪輯第 ${n} 段`} disabled={!a.previewReady || busy} onClick={onEdit}>
            <ScissorsIcon />
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`第 ${n} 段往上移`} disabled={busy || n === 1} onClick={() => onMove(-1)}>
            <ArrowUpIcon />
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`第 ${n} 段往下移`} disabled={busy || last} onClick={() => onMove(1)}>
            <ArrowDownIcon />
          </Button>
          <Button asChild size="icon-sm" variant="ghost" aria-label={`下載第 ${n} 段原始檔`}>
            <a href={chant.originalUrl(a.id)} download={a.filename}><DownloadIcon /></a>
          </Button>
          {isAdmin && (
            <Button type="button" size="icon-sm" variant="ghost" className="text-destructive" aria-label={`刪除第 ${n} 段`} disabled={busy} onClick={onRemove}>
              <Trash2Icon />
            </Button>
          )}
        </div>
      </div>
      {playing && <audio controls autoPlay preload="none" src={chant.previewUrl(a.id)} className="w-full" aria-label={`第 ${n} 段試聽`} />}
    </li>
  )
}

function PartRow({ label, part, asset, year, slot, busy, onSlot, onError, playing, setPlaying }: {
  label: string; part: 'intro' | 'outro'; asset: ChantAsset | null; year: number; slot: ChantSlot; busy: boolean
  onSlot: (s: ChantSlot) => void; onError: (m: string) => void; playing: number | null; setPlaying: (id: number | null) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const replace = async (file: File | undefined) => {
    if (!file) return
    setProgress(0)
    onError('')
    try {
      onSlot(await chant.uploadPart(year, slot.slot, part, file, setProgress))
    } catch (e) {
      onError(e instanceof Error ? e.message : '上傳失敗')
    } finally {
      setProgress(null)
    }
  }
  const clear = async () => {
    try {
      onSlot(await chant.clearPart(year, slot.slot, part, slot.version))
    } catch (e) {
      onError(e instanceof Error ? e.message : '操作失敗')
    }
  }
  const isPlaying = asset !== null && playing === asset.id
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="shrink-0 font-medium">{label}</span>
        <div className="flex min-w-0 flex-1 flex-col">
          {asset ? (
            <>
              <span className="flex flex-wrap items-center gap-1.5"><span className="truncate">{asset.filename}</span><AssetBadges asset={asset} /></span>
              <span className="text-xs text-muted-foreground">{formatDuration(asset.durationMs)} · 每年沿用，換了以後新年度也用新的</span>
            </>
          ) : <span className="text-muted-foreground">沒有{label}</span>}
          {progress !== null && <span className="text-xs" role="status">上傳中 {Math.round(progress * 100)}%</span>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {asset && (
            <Button type="button" size="icon-sm" variant="ghost" aria-label={isPlaying ? `停止試聽${label}` : `試聽${label}`} disabled={!asset.previewReady}
              onClick={() => setPlaying(isPlaying ? null : asset.id)}>
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={busy || progress !== null} onClick={() => input.current?.click()}>
            {asset ? '更換' : `上傳${label}`}
          </Button>
          {asset && (
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`不用${label}`} disabled={busy || slot.programId === null} onClick={clear}>
              <XIcon />
            </Button>
          )}
          <input ref={input} type="file" accept="audio/*,.wav,.mp3,.m4a" className="hidden" aria-label={`上傳${label}`}
            onChange={(e) => { void replace(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      </div>
      {isPlaying && asset && <audio controls autoPlay preload="none" src={chant.previewUrl(asset.id)} className="w-full" aria-label={`${label}試聽`} />}
    </div>
  )
}

function JoinSettings({ slot, busy, onSave }: { slot: ChantSlot; busy: boolean; onSave: (s: ChantSettings) => void }) {
  const [mode, setMode] = useState<JoinMode>(slot.joinMode)
  const [gap, setGap] = useState(secondsText(slot.gapMs))
  const [fade, setFade] = useState(secondsText(slot.fadeMs))
  const [cross, setCross] = useState(secondsText(slot.crossfadeMs))
  const key = `${slot.slot}-${slot.version}`
  const [seen, setSeen] = useState(key)
  if (seen !== key) {
    // 別處改過（或存檔回來）就跟著伺服器的值
    setSeen(key)
    setMode(slot.joinMode); setGap(secondsText(slot.gapMs)); setFade(secondsText(slot.fadeMs)); setCross(secondsText(slot.crossfadeMs))
  }
  const gapMs = parseSeconds(gap, 0, 10_000)
  const fadeMs = parseSeconds(fade, 0, 5_000)
  const crossMs = parseSeconds(cross, 100, 10_000)
  const valid = mode === 'GAP' ? gapMs !== null && fadeMs !== null : crossMs !== null
  const dirty = mode !== slot.joinMode || gapMs !== slot.gapMs || fadeMs !== slot.fadeMs || crossMs !== slot.crossfadeMs
  const id = `join-${slot.slot}`
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field className="w-auto gap-1">
        <FieldLabel htmlFor={`${id}-mode`} className="text-xs text-muted-foreground">段間接法</FieldLabel>
        <Select value={mode} onValueChange={(v) => setMode(v as JoinMode)}>
          <SelectTrigger id={`${id}-mode`} size="sm" className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{(['GAP', 'CROSSFADE'] as JoinMode[]).map((m) => <SelectItem key={m} value={m}>{JOIN_LABEL[m]}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      {mode === 'GAP' ? (
        <>
          <SecondsField id={`${id}-gap`} label="間隔（秒）" value={gap} onChange={setGap} invalid={gapMs === null} />
          <SecondsField id={`${id}-fade`} label="淡入淡出（秒）" value={fade} onChange={setFade} invalid={fadeMs === null} />
        </>
      ) : (
        <SecondsField id={`${id}-cross`} label="交叉淡化（秒）" value={cross} onChange={setCross} invalid={crossMs === null} />
      )}
      <Button type="button" size="sm" variant="secondary" disabled={busy || !valid || !dirty}
        onClick={() => onSave({ joinMode: mode, gapMs: gapMs ?? slot.gapMs, fadeMs: fadeMs ?? slot.fadeMs, crossfadeMs: crossMs ?? slot.crossfadeMs })}>
        套用
      </Button>
    </div>
  )
}

function SecondsField({ id, label, value, onChange, invalid }: { id: string; label: string; value: string; onChange: (v: string) => void; invalid: boolean }) {
  return (
    <Field className="w-24 gap-1">
      <FieldLabel htmlFor={id} className="text-xs text-muted-foreground">{label}</FieldLabel>
      <Input id={id} inputMode="decimal" className="h-8" value={value} aria-invalid={invalid} onChange={(e) => onChange(e.target.value)} />
    </Field>
  )
}
