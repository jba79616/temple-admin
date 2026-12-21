import { useState } from 'react'
import { ExternalLinkIcon, TagIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cellText, MAX_REPRINT_PATH, reprintPath, START_CELLS, type LabelMarks } from '@/lib/labelReprint'
import PdfButton from '../print/PdfButton'

/**
 * 帖子名單上方的「印壞的帖子標籤」列：已標記幾張、全部清除（不問，toast 可以復原）、
 * 選從第幾格開始後直接開或下載「只印標記的」（同一條 /print/labels?only=…&start=n，排版跟標籤頁一樣）。
 * ids 是還在整份標籤裡的標記，依整份的順序；missing 是已不在寄送名單的標記（不會印）。
 */
export default function LabelMarkBar({ marks, ids, missing, yearLabel }: { marks: LabelMarks; ids: number[]; missing: number[]; yearLabel: string }) {
  const [start, setStart] = useState(1)
  const path = reprintPath(ids, start)
  const tooLong = path.length > MAX_REPRINT_PATH
  const canPrint = ids.length > 0 && !tooLong

  function clearAll() {
    const before = marks.ids
    if (before.length === 0) return
    marks.clear()
    toast(`已清除 ${before.length} 張印壞標記`, { action: { label: '復原', onClick: () => marks.restore(before) } })
  }

  return (
    <Card size="sm" data-label-mark-bar="">
      <CardContent className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <TagIcon className="size-4 text-muted-foreground" />
          <span className="font-medium">印壞的帖子標籤</span>
          <Badge variant={ids.length > 0 ? 'destructive' : 'secondary'} data-label-mark-count="">已標記 {ids.length} 張</Badge>
          <span className="text-xs text-muted-foreground">{yearLabel} · 跟標籤頁的標記同一份</span>
          <Button type="button" size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive md:ml-0" disabled={marks.ids.length === 0} onClick={clearAll}>
            <Trash2Icon />全部清除
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:ml-auto">
          <Label htmlFor="mailing-reprint-start" className="shrink-0">從第幾格開始</Label>
          <Select value={String(start)} onValueChange={(v) => setStart(Number(v))}>
            <SelectTrigger id="mailing-reprint-start" size="sm" className="w-44 max-md:flex-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              {START_CELLS.map((c) => <SelectItem key={c} value={String(c)}>第 {c} 格（{cellText(c)}）</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex w-full flex-wrap gap-2 md:w-auto">
            <Button type="button" size="sm" disabled={!canPrint} onClick={() => window.open(path, '_blank', 'noopener')}><ExternalLinkIcon />只印標記的</Button>
            <PdfButton path={path} label="下載標記的 PDF" disabled={!canPrint} />
          </div>
        </div>
        {(missing.length > 0 || tooLong) && (
          <p className="basis-full text-xs text-warning-foreground" data-label-marks-missing="">
            {missing.length > 0 && <>另有 {missing.length} 張標記已不在寄送名單（刪除、暫停或改成國外地址），不會印。
              <Button type="button" size="xs" variant="link" className="h-auto px-1" onClick={() => marks.remove(...missing)}>移除這些</Button></>}
            {tooLong && <span className="text-destructive">標記太多，網址放不下；請直接印整份標籤。</span>}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
