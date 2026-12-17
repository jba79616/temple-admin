import { useEffect, useRef, useState } from 'react'
import { PauseIcon, PlayIcon, Redo2Icon, RotateCcwIcon, ScissorsIcon, Trash2Icon, Undo2Icon, ZoomInIcon, ZoomOutIcon } from 'lucide-react'
import WaveSurfer from 'wavesurfer.js'
import RegionsPlugin, { type Region } from 'wavesurfer.js/dist/plugins/regions.esm.js'
import TimelinePlugin from 'wavesurfer.js/dist/plugins/timeline.esm.js'
import { chant } from '@/api'
import type { ChantSegment, ChantSlot, EditList } from '@/api/types'
import { ErrorAlert } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import {
  EMPTY_EDIT, editProblem, editedDuration, formatClock, formatDuration, historyOf, isEmptyEdit, joinPoints, normalizeEdit, pushHistory, redo,
  skipTarget, undo,
} from '@/lib/chant'

const HEAD = 'trim-head'
const TAIL = 'trim-tail'
const CUT_COLOR = 'rgba(220, 38, 38, 0.25)'
const TRIM_COLOR = 'rgba(100, 116, 139, 0.35)'
const ZOOMS = [0, 2, 5, 10, 25, 50, 100]

/**
 * 剪一段錄音（非破壞式）：在波形上拖拉選範圍就是「刪除這一段」，也可以從游標剪頭剪尾。
 * 波形資料與試聽檔都是後端先算好的（peaks JSON、96k MP3），瀏覽器不解碼原始大檔，也不做任何音訊運算；
 * 「播放剪後結果」只是播到剪掉的地方就跳過去。存的是剪輯清單，原始檔不動，隨時可以改回去。
 */
export default function SegmentEditor({ segment, slot, onClose, onSaved }: {
  segment: ChantSegment; slot: ChantSlot; onClose: () => void; onSaved: (slot: ChantSlot) => void
}) {
  const durationMs = segment.asset.durationMs
  const [history, setHistory] = useState(() => historyOf(normalizeEdit(segment.edit, durationMs)))
  const edit = history.present
  const editRef = useRef(edit)
  editRef.current = edit
  const box = useRef<HTMLDivElement>(null)
  const ws = useRef<WaveSurfer | null>(null)
  const regions = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null)
  const syncing = useRef(false)
  const skipping = useRef(true)
  const clip = useRef<HTMLAudioElement>(null)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [timeMs, setTimeMs] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [zoom, setZoom] = useState(0)
  const [saving, setSaving] = useState(false)
  const [listening, setListening] = useState<number | null>(null)
  const [clipLoaded, setClipLoaded] = useState(false)

  const commit = (next: EditList) => setHistory((h) => pushHistory(h, normalizeEdit(next, durationMs)))

  // 建立波形：peaks 由後端算好，播放器串流試聽 MP3（MediaElement），不下載解碼整個檔
  useEffect(() => {
    let cancelled = false
    let instance: WaveSurfer | null = null
    chant.peaks(segment.asset.id).then((data) => {
      if (cancelled || !box.current) return
      instance = WaveSurfer.create({
        container: box.current, height: 140, normalize: true, barWidth: 1, barGap: 1, waveColor: '#94a3b8', progressColor: '#b45309',
        cursorColor: '#b45309', cursorWidth: 2, url: chant.previewUrl(segment.asset.id), peaks: [data.peaks], duration: durationMs / 1000,
        dragToSeek: false, autoScroll: true, autoCenter: true,
        plugins: [TimelinePlugin.create({ height: 16, style: { fontSize: '11px', color: '#64748b' } })],
      })
      const reg = instance.registerPlugin(RegionsPlugin.create())
      reg.enableDragSelection({ color: CUT_COLOR }, 4)
      reg.on('region-created', (r: Region) => {
        if (syncing.current) return
        // 拖拉選出來的範圍：加一個刪除區間
        const cut = { startMs: Math.round(r.start * 1000), endMs: Math.round(r.end * 1000) }
        r.remove()
        if (cut.endMs - cut.startMs >= 100) commit({ ...editRef.current, cuts: [...editRef.current.cuts, cut] })
      })
      reg.on('region-updated', () => { if (!syncing.current) commit(fromRegions(reg.getRegions(), durationMs)) })
      instance.on('timeupdate', (t) => {
        const ms = t * 1000
        setTimeMs(ms)
        if (!skipping.current || !instance?.isPlaying()) return
        const target = skipTarget(ms, editRef.current, durationMs)
        if (target === 'end') instance.pause()
        else if (target !== null) instance.setTime(target / 1000)
      })
      instance.on('play', () => setPlaying(true))
      instance.on('pause', () => setPlaying(false))
      instance.on('ready', () => setReady(true))
      instance.on('error', () => setLoadError('試聽檔載入失敗，請關掉再開一次'))
      ws.current = instance
      regions.current = reg
    }).catch((e) => setLoadError(e instanceof Error ? e.message : '波形載入失敗'))
    return () => {
      cancelled = true
      instance?.destroy()
      ws.current = null
      regions.current = null
    }
  }, [segment.asset.id, durationMs])

  // 剪輯清單 → 波形上的區塊（灰色是剪頭剪尾，紅色是刪除的地方）
  useEffect(() => {
    const reg = regions.current
    if (!ready || !reg) return
    syncing.current = true
    reg.clearRegions()
    const d = durationMs / 1000
    if (edit.trimStartMs !== null) {
      reg.addRegion({ id: HEAD, start: 0, end: edit.trimStartMs / 1000, color: TRIM_COLOR, drag: false, resizeStart: false })
    }
    if (edit.trimEndMs !== null) {
      reg.addRegion({ id: TAIL, start: edit.trimEndMs / 1000, end: d, color: TRIM_COLOR, drag: false, resizeEnd: false })
    }
    edit.cuts.forEach((c, i) => reg.addRegion({ id: `cut-${i}`, start: c.startMs / 1000, end: c.endMs / 1000, color: CUT_COLOR, content: `刪 ${i + 1}` }))
    syncing.current = false
  }, [edit, ready, durationMs])

  const play = (skip: boolean) => {
    const w = ws.current
    if (!w) return
    if (w.isPlaying()) { w.pause(); return }
    skipping.current = skip
    if (skip) {
      const target = skipTarget(w.getCurrentTime() * 1000, edit, durationMs)
      if (target === 'end') w.setTime((edit.trimStartMs ?? 0) / 1000)
      else if (target !== null) w.setTime(target / 1000)
    }
    void w.play()
  }

  const at = Math.round(timeMs)
  const trimHere = (side: 'start' | 'end') => commit(side === 'start' ? { ...edit, trimStartMs: at } : { ...edit, trimEndMs: at })
  const zoomBy = (delta: 1 | -1) => {
    const next = Math.max(0, Math.min(ZOOMS.length - 1, zoom + delta))
    setZoom(next)
    ws.current?.zoom(ZOOMS[next])
  }
  // 聽刪除點前後：後端照目前（還沒存也可以）的清單，從原始檔算出那 10 秒
  const listenJoin = async (i: number) => {
    const point = joinPoints(edit, durationMs)[i]
    const el = clip.current
    if (!el || point === undefined) return
    ws.current?.pause()
    setError('')
    setListening(i)
    try {
      const blob = await chant.clip(segment.id, edit, point)
      if (el.src.startsWith('blob:')) URL.revokeObjectURL(el.src)
      el.src = URL.createObjectURL(blob)
      setClipLoaded(true)
      await el.play()
    } catch (e) {
      setError(e instanceof Error ? e.message : '刪除點試聽失敗')
    } finally {
      setListening(null)
    }
  }
  const savedEdit = normalizeEdit(segment.edit, durationMs)
  const dirty = JSON.stringify(savedEdit) !== JSON.stringify(edit)
  const problem = editProblem(edit, durationMs)
  const save = async () => {
    setSaving(true)
    setError('')
    try {
      onSaved(await chant.edit(segment.id, slot.version, edit))
    } catch (e) {
      setError(e instanceof Error ? e.message : '儲存失敗')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="sm:max-w-5xl" onKeyDown={(e) => {
        if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); play(true) }
      }}>
        <DialogHeader>
          <DialogTitle>剪輯：{segment.asset.filename}</DialogTitle>
          <DialogDescription>
            在波形上按住拖拉，選起來的範圍會被刪除（紅色）；灰色是剪掉的頭尾。拖區塊邊緣可以調整。原始錄音不會被改，隨時可以改回去。
          </DialogDescription>
        </DialogHeader>
        <ErrorAlert>{loadError || error}</ErrorAlert>
        <div className="flex flex-col gap-2">
          <div className="relative min-h-40 rounded-md border bg-muted/30 p-1" data-testid="waveform">
            <div ref={box} />
            {!ready && !loadError && <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground"><Spinner />載入波形…</div>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button type="button" size="sm" disabled={!ready} onClick={() => play(true)}>
              {playing ? <PauseIcon /> : <PlayIcon />}{playing ? '暫停' : '播放剪後結果'}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={!ready} onClick={() => play(false)}>播放原始錄音</Button>
            <span className="tabular-nums text-muted-foreground" aria-live="off">{formatClock(timeMs)} / {formatClock(durationMs)}</span>
            <span className="ml-auto flex items-center gap-1">
              <Button type="button" size="icon-sm" variant="ghost" aria-label="縮小" disabled={!ready || zoom === 0} onClick={() => zoomBy(-1)}><ZoomOutIcon /></Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="放大" disabled={!ready || zoom === ZOOMS.length - 1} onClick={() => zoomBy(1)}><ZoomInIcon /></Button>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" disabled={!ready} onClick={() => trimHere('start')}><ScissorsIcon />從游標剪頭</Button>
            <Button type="button" size="sm" variant="outline" disabled={!ready} onClick={() => trimHere('end')}><ScissorsIcon />從游標剪尾</Button>
            <Button type="button" size="sm" variant="ghost" disabled={history.past.length === 0} onClick={() => setHistory(undo)}><Undo2Icon />復原</Button>
            <Button type="button" size="sm" variant="ghost" disabled={history.future.length === 0} onClick={() => setHistory(redo)}><Redo2Icon />重做</Button>
            <Button type="button" size="sm" variant="ghost" disabled={isEmptyEdit(edit)} onClick={() => commit(EMPTY_EDIT)}><RotateCcwIcon />回到原始錄音</Button>
          </div>
          <EditSummary edit={edit} durationMs={durationMs} listening={listening} onListen={(i) => void listenJoin(i)}
            onRemoveCut={(i) => commit({ ...edit, cuts: edit.cuts.filter((_, n) => n !== i) })}
            onClearTrim={(side) => commit(side === 'start' ? { ...edit, trimStartMs: null } : { ...edit, trimEndMs: null })} />
          <audio ref={clip} controls className={clipLoaded ? 'h-8 w-full' : 'hidden'} aria-label="刪除點前後試聽" />
        </div>
        <DialogFooter className="items-center gap-2">
          <span className="mr-auto text-sm text-muted-foreground" role="status">
            {problem ?? `剪後 ${formatDuration(editedDuration(edit, durationMs))}（原始 ${formatDuration(durationMs)}）`}
          </span>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="button" disabled={saving || !dirty || problem !== null} onClick={save}>{saving && <Spinner />}儲存剪輯</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** 波形上的區塊 → 剪輯清單 */
function fromRegions(list: Region[], durationMs: number): EditList {
  const ms = (s: number) => Math.round(s * 1000)
  const head = list.find((r) => r.id === HEAD)
  const tail = list.find((r) => r.id === TAIL)
  return {
    trimStartMs: head ? ms(head.end) : null,
    trimEndMs: tail ? Math.min(durationMs, ms(tail.start)) : null,
    cuts: list.filter((r) => r.id !== HEAD && r.id !== TAIL).map((r) => ({ startMs: ms(r.start), endMs: ms(r.end) })),
  }
}

function EditSummary({ edit, durationMs, listening, onListen, onRemoveCut, onClearTrim }: {
  edit: EditList; durationMs: number; listening: number | null; onListen: (i: number) => void; onRemoveCut: (i: number) => void
  onClearTrim: (side: 'start' | 'end') => void
}) {
  const joins = joinPoints(edit, durationMs)
  // 刪除區間 i 對到第幾個刪除點：剪頭剪尾吃掉的刪除區間沒有接點
  const joinIndex = (i: number) => {
    const c = edit.cuts[i]
    const touchesHead = c.startMs <= (edit.trimStartMs ?? 0)
    const before = edit.cuts.slice(0, i).filter((x) => x.startMs > (edit.trimStartMs ?? 0)).length
    return touchesHead || c.endMs >= (edit.trimEndMs ?? durationMs) || before >= joins.length ? -1 : before
  }
  if (isEmptyEdit(edit)) return <p className="text-sm text-muted-foreground">還沒有剪輯，匯出時用整段原始錄音。</p>
  return (
    <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="剪輯清單">
      {edit.trimStartMs !== null && (
        <li className="flex items-center gap-2 px-2 py-1.5">
          <span className="flex-1">剪頭：0:00.0 – {formatClock(edit.trimStartMs)}</span>
          <Button type="button" size="xs" variant="ghost" onClick={() => onClearTrim('start')}>不剪</Button>
        </li>
      )}
      {edit.cuts.map((c, i) => {
        const j = joinIndex(i)
        return (
          <li key={`${c.startMs}-${c.endMs}`} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
            <span className="flex-1">刪 {i + 1}：{formatClock(c.startMs)} – {formatClock(c.endMs)}（{formatDuration(c.endMs - c.startMs)}）</span>
            {j >= 0 && (
              <Button type="button" size="xs" variant="outline" disabled={listening !== null} onClick={() => onListen(j)}>
                {listening === j && <Spinner />}聽刪除點前後 5 秒
              </Button>
            )}
            <Button type="button" size="icon-xs" variant="ghost" aria-label={`取消刪 ${i + 1}`} onClick={() => onRemoveCut(i)}><Trash2Icon /></Button>
          </li>
        )
      })}
      {edit.trimEndMs !== null && (
        <li className="flex items-center gap-2 px-2 py-1.5">
          <span className="flex-1">剪尾：{formatClock(edit.trimEndMs)} – {formatClock(durationMs)}</span>
          <Button type="button" size="xs" variant="ghost" onClick={() => onClearTrim('end')}>不剪</Button>
        </li>
      )}
    </ul>
  )
}
