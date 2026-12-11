import { SearchIcon } from 'lucide-react'
import { ErrorAlert } from '@/components/Page'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { MemberMove } from './useMemberMove'

export default function MovePanel({ move, name, blockedAsHead }: { move: MemberMove; name: string; blockedAsHead: boolean }) {
  return (
    <Dialog open={move.open} onOpenChange={(open) => { if (!open) move.close() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>把 {name} 移到別戶</DialogTitle>
          <DialogDescription>移過去後排在目標戶最後；不會變成目標戶的戶長。</DialogDescription>
        </DialogHeader>
        {blockedAsHead ? (
          <Alert variant="warning"><AlertDescription>這位是戶長，請先回戶頁把其他成員設為戶長，再移戶。</AlertDescription></Alert>
        ) : (
          <div className="flex flex-col gap-3">
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); move.search() }}>
              <Input value={move.query} autoFocus aria-label="目標戶" onChange={(e) => move.setQuery(e.target.value)} placeholder="目標戶：戶長姓名、電話或戶號" />
              <Button type="submit" variant="outline" disabled={!move.query.trim()}><SearchIcon />搜尋</Button>
            </form>
            {move.hits.length > 0 && (
              <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
                {move.hits.map((h) => (
                  <Button key={h.id} type="button" variant="outline" className="h-auto justify-start py-2 text-left whitespace-normal" disabled={move.busy} onClick={() => move.moveTo(h)}>
                    戶 {h.householdNumber} {h.headName ?? ''} · {h.cityDistrict || '—'} · {h.memberCount} 人
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        <ErrorAlert>{move.error}</ErrorAlert>
        <DialogFooter><Button type="button" variant="outline" onClick={move.close}>返回</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
