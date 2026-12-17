import { useEffect, useRef } from 'react'
import { scan as scanApi } from '@/api'
import type { PaperRectView } from '@/api/types'
import { cn } from '@/lib/utils'
import type { BoxMark } from '@/lib/scanDraft'

/** 拉正後的掃描圖是整張 A4（210 × 297mm），框的位置用百分比疊上去 */
const W = 210
const H = 297

const pct = (r: PaperRectView) => ({ left: `${(r.x / W) * 100}%`, top: `${(r.y / H) * 100}%`, width: `${(r.w / W) * 100}%`, height: `${(r.h / H) * 100}%` })

/**
 * 一頁掃描圖：不確定的框塗黃、有勾的框綠色外框；focus 是目前游標所在那位成員的那一列（藍框）。
 * zoom 時放大兩倍、捲到 focus 那一列。aligned=false（找不到四角）只顯示原圖，不畫框。
 */
export default function ScanImage({ pageId, aligned, marks, focus, zoom, label }: {
  pageId: number; aligned: boolean; marks: BoxMark[]; focus?: PaperRectView | null; zoom: boolean; label: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const focusRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (zoom && focusRef.current && box.current) {
      const el = focusRef.current
      const c = box.current
      c.scrollTo({ top: el.offsetTop - c.clientHeight / 3, left: Math.max(0, el.offsetLeft - 24), behavior: 'smooth' })
    }
  }, [zoom, focus])
  return (
    <div ref={box} className={cn('relative overflow-auto rounded-md border bg-white', zoom ? 'h-[calc(100vh-11rem)]' : '')} data-scan-image={pageId}>
      <div className="relative" style={{ width: zoom ? '200%' : '100%' }}>
        <img src={scanApi.imageUrl(pageId)} alt={label} className="block w-full select-none" draggable={false} />
        {aligned && marks.filter((m) => m.state !== 'EMPTY').map((m, i) => (
          <div key={i} data-mark={m.state} title={m.state === 'UNCERTAIN' ? '不確定' : '有勾'}
            className={cn('pointer-events-none absolute rounded-sm', m.state === 'UNCERTAIN' ? 'bg-warning/35 ring-2 ring-warning' : 'ring-2 ring-success/80')}
            style={pct(m.rect)} />
        ))}
        {aligned && focus && <div ref={focusRef} className="pointer-events-none absolute rounded-sm ring-2 ring-primary" style={pct(focus)} />}
      </div>
    </div>
  )
}

/** 新成員手寫那一列、八卦斗編號那一列放大顯示（同一張圖切出那一塊；位移用圖本身大小的百分比，不受外框高度影響） */
export function ScanCrop({ pageId, area, className }: { pageId: number; area: PaperRectView; className?: string }) {
  const scale = W / area.w
  return (
    <div className={cn('relative overflow-hidden rounded-md border bg-white', className)} style={{ aspectRatio: `${area.w} / ${area.h}` }} data-scan-crop="">
      <img src={scanApi.imageUrl(pageId)} alt="新成員手寫" draggable={false} className="absolute max-w-none select-none"
        style={{ width: `${scale * 100}%`, left: 0, top: 0, transform: `translate(${(-area.x / W) * 100}%, ${(-area.y / H) * 100}%)` }} />
    </div>
  )
}
