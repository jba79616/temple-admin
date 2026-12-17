import { useRef } from 'react'
import { DownloadIcon } from 'lucide-react'
import { chant } from '@/api'
import type { ChantJob } from '@/api/types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { formatClock, formatDuration, formatSize, jobRunning, jobStatusText } from '@/lib/chant'
import { rocDateTime } from '@/lib/roc'

/**
 * 匯出工作的狀態：進度條，做完列出下載（全部燈種時第一個是 ZIP，後面是各燈的 MP3，手機可以一個一個下載）。
 * 給了 slot 時只列那一燈的 MP3（燈種卡片上用，全部燈種一起匯出的 ZIP 只在頁面上方出現一次）。
 */
export function ExportStatus({ job, slot, label = '上次匯出' }: { job: ChantJob; slot?: string; label?: string }) {
  const running = jobRunning(job)
  const files = slot === undefined ? job.files : job.files.filter((f) => f.slot === slot)
  return (
    <div className="flex flex-col gap-1.5 text-sm" data-testid={`job-${job.id}`}>
      <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
        <span>{label}：{rocDateTime(job.finishedAt ?? job.createdAt)}</span>
        <span className={cn(job.status === 'FAILED' && 'text-destructive', job.status === 'DONE' && 'text-success-foreground')} role="status">
          {jobStatusText(job)}
        </span>
      </div>
      {running && <Progress value={(job.progress ?? 0) * 100} aria-label="匯出進度" />}
      {job.status === 'DONE' && (
        <ul className="flex flex-col gap-1">
          {files.map((f) => (
            <li key={f.index}>
              <Button asChild variant={f.index === 0 || slot !== undefined ? 'default' : 'outline'} size="sm" className="h-auto max-w-full justify-start py-1.5 whitespace-normal">
                <a href={chant.fileUrl(job.id, f.index)} download={f.name}>
                  <DownloadIcon />
                  <span className="text-left break-all">{f.name}</span>
                  <span className="shrink-0 text-xs opacity-80">{formatSize(f.sizeBytes)}{f.name.endsWith('.mp3') ? ` · ${formatDuration(f.durationMs)}` : ''}</span>
                </a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 試聽接縫：每個接縫前後各 5 秒接成一個檔，點接縫名稱跳過去聽。 */
export function SeamsPlayer({ job }: { job: ChantJob }) {
  const audio = useRef<HTMLAudioElement>(null)
  if (jobRunning(job)) {
    return (
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <span role="status">試聽接縫：{jobStatusText(job)}</span>
        <Progress value={(job.progress ?? 0) * 100} aria-label="試聽接縫進度" />
      </div>
    )
  }
  if (job.status !== 'DONE') return <p className="text-sm text-destructive" role="status">試聽接縫：{jobStatusText(job)}</p>
  const file = job.files[0]
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3 text-sm">
      <span className="font-medium">試聽接縫（每個接縫前後各 5 秒）</span>
      <audio ref={audio} controls preload="metadata" src={chant.fileUrl(job.id, 0, true)} className="w-full" aria-label="試聽接縫" />
      <ol className="flex flex-wrap gap-1.5">
        {file.marks.map((m, i) => (
          <li key={i}>
            <Button type="button" size="xs" variant="outline" onClick={() => {
              const el = audio.current
              if (!el) return
              el.currentTime = Math.max(0, m.atMs / 1000 - 5.5)
              void el.play()
            }}>
              {formatClock(m.atMs)} {m.label.replace(/（[^）]*）/g, '')}
            </Button>
          </li>
        ))}
      </ol>
    </div>
  )
}
