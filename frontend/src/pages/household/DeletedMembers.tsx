import { ChevronRightIcon, RotateCcwIcon } from 'lucide-react'
import type { DeletedMemberView } from '@/api/types'
import { genderLabel } from '@/lib/labels'
import { rocDateTime } from '@/lib/roc'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { DesktopOnly, MobileItem, MobileList } from '@/components/MobileList'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export default function DeletedMembers({ members, onRestore }: { members: DeletedMemberView[]; onRestore: (memberId: number) => void }) {
  return (
    <Collapsible asChild>
      <Card className="gap-0 py-0">
        <CollapsibleTrigger className="group flex w-full flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 text-left">
          <ChevronRightIcon className="size-4 transition-transform group-data-[state=open]:rotate-90" />
          <span className="font-semibold">已刪除成員（{members.length}）</span>
          <span className="text-xs text-muted-foreground">歷年安燈紀錄都還在；復原後排在成員列最後，戶內沒戶長時直接成為戶長</span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <DesktopOnly>
          <Table className="min-w-[640px] border-t">
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                {['姓名', '性別', '生辰', '刪除時間', '原因', ''].map((h, i) => <TableHead key={i} className="text-xs text-muted-foreground">{h}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="font-semibold">{d.name}</TableCell>
                  <TableCell>{genderLabel(d.gender)}</TableCell>
                  <TableCell className="text-xs">{d.birthText}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{rocDateTime(d.deletedAt)}</TableCell>
                  <TableCell className="text-xs whitespace-normal text-muted-foreground">{d.deleteReason ?? '—'}</TableCell>
                  <TableCell><Button type="button" size="sm" variant="outline" onClick={() => onRestore(d.id)}><RotateCcwIcon />復原</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </DesktopOnly>
          <MobileList className="border-t" label="已刪除成員">
            {members.map((d) => (
              <MobileItem key={d.id} title={d.name} right={<Button type="button" size="sm" variant="outline" onClick={() => onRestore(d.id)}><RotateCcwIcon />復原</Button>}
                meta={[genderLabel(d.gender), d.birthText, `刪除 ${rocDateTime(d.deletedAt)}`]}>
                {d.deleteReason && `原因：${d.deleteReason}`}
              </MobileItem>
            ))}
          </MobileList>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
