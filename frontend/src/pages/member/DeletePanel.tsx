import type { MemberView } from '@/api/types'
import { ErrorAlert } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import type { MemberRemoval } from './useMemberRemoval'

export default function DeletePanel({ removal, name, newHeadCandidates }: { removal: MemberRemoval; name: string; newHeadCandidates: MemberView[] | null }) {
  return (
    <Dialog open={removal.open} onOpenChange={(open) => { if (!removal.busy) removal.setOpen(open) }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>刪除成員 {name}</DialogTitle>
          <DialogDescription>刪除後不再出現在搜尋、名冊和列印，今年已安的燈也不會再印。安燈、單據與收款紀錄都保留，之後可以在戶頁「已刪除成員」復原。</DialogDescription>
        </DialogHeader>
        <form id="delete-form" onSubmit={(e) => { e.preventDefault(); if (removal.canConfirm) removal.confirm() }}>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="dr">刪除原因（必填）</FieldLabel>
              <Input id="dr" autoFocus value={removal.reason} onChange={(e) => removal.setReason(e.target.value)} placeholder="例如：重複建檔，與別戶的同一人" />
            </Field>
            {newHeadCandidates && (
              <Field>
                <FieldLabel htmlFor="nh">這位是戶長，請先指定新戶長</FieldLabel>
                <Select value={removal.newHeadId === '' ? '' : String(removal.newHeadId)} onValueChange={(v) => removal.setNewHeadId(v ? Number(v) : '')}>
                  <SelectTrigger id="nh" className="w-full"><SelectValue placeholder="請選擇" /></SelectTrigger>
                  <SelectContent>{newHeadCandidates.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            )}
          </FieldGroup>
        </form>
        <ErrorAlert>{removal.error}</ErrorAlert>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => removal.setOpen(false)}>返回</Button>
          <Button type="submit" form="delete-form" variant="destructive" disabled={!removal.canConfirm}>{removal.busy && <Spinner />}{removal.busy ? '刪除中…' : '確認刪除'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
