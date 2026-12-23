import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PencilIcon, PrinterIcon, Trash2Icon } from 'lucide-react'
import type { HouseholdDetail, MemberView } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { householdBaguaCardsPath } from '@/lib/orders'
import type { HouseholdMailing } from './useHouseholdMailing'

function Item({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" title={title}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

export default function HouseholdHeader({ detail, head, mailing, onDelete }: { detail: HouseholdDetail; head?: MemberView; mailing: HouseholdMailing; onDelete: () => void }) {
  const row = mailing.row
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4 xl:grid-cols-8">
          <Item label="戶號"><span className="text-2xl font-bold tabular-nums">{detail.householdNumber}</span></Item>
          <Item label="戶長"><span className="text-lg font-bold">{head?.name ?? '（未指定）'}</span></Item>
          <Item label="縣市鄉鎮市區">{(detail.city ?? '') + (detail.district ?? '') || '—'}</Item>
          <Item label="地址">{detail.address ?? '—'}</Item>
          <Item label="電話">{detail.phone ?? '—'}</Item>
          <Item label="聯絡備註">{detail.contactNote ?? '—'}</Item>
          <Item label="斗首" title="參加安斗申報單印的斗首；空白＝用戶長">
            {detail.douHeadName ?? <span className="text-muted-foreground">空白＝用戶長{head ? `（${head.name}）` : ''}</span>}
          </Item>
          <Item label="寄帖" title="勾了就列在帖子名單，寄給戶長、用戶地址">
            <span className="flex flex-wrap items-center gap-2">
              <Checkbox aria-label="寄帖" checked={row?.active ?? false} disabled={mailing.busy} onCheckedChange={(c) => mailing.toggle(c === true)} />
              {row?.overseas && <span className="text-xs text-muted-foreground" title="地址不是臺灣，標籤不印">國外地址不寄</span>}
              {row && (row.recipientName || row.note) && <Link to="/mailing" className="text-xs text-muted-foreground underline-offset-4 hover:underline">{row.recipientName ? `收件人 ${row.recipientName}` : row.note}</Link>}
            </span>
          </Item>
        </dl>
        <div className="flex flex-wrap gap-2 lg:flex-col">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button asChild variant="outline" size="sm">
                <a href={`/print/cards?householdId=${detail.id}&year=${detail.year}`} target="_blank" rel="noreferrer"><PrinterIcon />印本戶安燈卡</a>
              </Button>
            </TooltipTrigger>
            <TooltipContent>這戶今年所有的燈，不管印過沒；資料改了或卡片印壞、弄丟時補印</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button asChild variant="outline" size="sm">
                <a href={householdBaguaCardsPath(detail.id, detail.year)} target="_blank" rel="noreferrer"><PrinterIcon />印本戶八卦小卡</a>
              </Button>
            </TooltipTrigger>
            <TooltipContent>這戶今年安的每一項八卦斗各一張（58×45mm，A4 一頁 18 張），印名字、生辰、住址</TooltipContent>
          </Tooltip>
          <Button asChild variant="outline" size="sm"><Link to={`/households/${detail.id}/edit`}><PencilIcon />改戶資料</Link></Button>
          <Button type="button" variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={onDelete}><Trash2Icon />刪除整戶</Button>
        </div>
      </CardContent>
    </Card>
  )
}
