import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { UploadIcon } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { AUDIO_ACCEPT, isAudioFile } from '@/lib/chant'

export interface UploadItem { key: string; name: string; progress: number; status: 'waiting' | 'uploading' | 'done' | 'error'; message?: string }

/**
 * 上傳一批檔案：一次一個照順序傳（進度清楚，伺服器也不會同時收好幾個大檔）。
 * upload 回傳要提示的文字（重複、也用在別的年度）或 null。
 */
export function useUploadQueue(upload: (file: File, onProgress: (f: number) => void) => Promise<string | null>) {
  const [items, setItems] = useState<UploadItem[]>([])
  const busy = items.some((i) => i.status === 'waiting' || i.status === 'uploading')
  const patch = (key: string, p: Partial<UploadItem>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)))

  const start = async (files: File[]) => {
    const batch = files.map((f, n) => ({ file: f, item: { key: `${Date.now()}-${n}-${f.name}`, name: f.name, progress: 0, status: 'waiting' as const } }))
    setItems((list) => [...list.filter((i) => i.status !== 'done'), ...batch.map((b) => b.item)])
    for (const { file, item } of batch) {
      patch(item.key, { status: 'uploading' })
      try {
        const notice = await upload(file, (progress) => patch(item.key, { progress }))
        patch(item.key, { status: 'done', progress: 1, message: notice ?? undefined })
        if (notice) toast.warning(notice)
      } catch (e) {
        patch(item.key, { status: 'error', message: e instanceof Error ? e.message : '上傳失敗' })
      }
    }
    // 成功的留 3 秒讓人看到，失敗的留著直到下次上傳
    setTimeout(() => setItems((list) => list.filter((i) => i.status !== 'done' || i.message)), 3000)
  }
  return { items, busy, start }
}

/** 拖檔或按鈕選檔（可多選）。 */
export function DropZone({ onFiles, disabled, children, label = '上傳錄音' }: { onFiles: (files: File[]) => void; disabled?: boolean; children?: ReactNode; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    const audio = files.filter(isAudioFile)
    if (audio.length < files.length) toast.error(`${files.length - audio.length} 個不是聲音檔，沒有上傳`)
    if (audio.length > 0) onFiles(audio)
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (!disabled) take(e.dataTransfer.files)
  }
  return (
    <div
      data-testid="drop-zone"
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn('flex flex-col gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground transition-colors',
        over && 'border-primary bg-primary/5')}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          <UploadIcon />{label}
        </Button>
        <span className="hidden sm:inline">可一次選好幾個檔，也可以直接把檔案拖進來（WAV、MP3、M4A）</span>
        <input ref={input} type="file" multiple accept={AUDIO_ACCEPT} className="hidden" aria-label={label}
          onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      </div>
      {children}
    </div>
  )
}

export function UploadList({ items }: { items: UploadItem[] }) {
  if (items.length === 0) return null
  return (
    <ul className="flex flex-col gap-1.5" aria-label="上傳進度">
      {items.map((i) => (
        <li key={i.key} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-foreground">{i.name}</span>
            <span className={cn('shrink-0', i.status === 'error' && 'text-destructive')} role="status">
              {i.status === 'waiting' ? '等待中' : i.status === 'uploading' ? `${Math.round(i.progress * 100)}%`
                : i.status === 'done' ? (i.message ? '已略過' : '完成') : i.message}
            </span>
          </div>
          {(i.status === 'uploading' || i.status === 'waiting') && <Progress value={i.progress * 100} aria-label={`${i.name} 上傳進度`} />}
        </li>
      ))}
    </ul>
  )
}
