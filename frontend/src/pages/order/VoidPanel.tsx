import { money } from '@/lib/roc'
import { ErrorAlert } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

interface Props {
  open: boolean
  paid: number
  reason: string
  onReason: (reason: string) => void
  busy: boolean
  /** 作廢失敗的訊息，顯示在對話框裡 */
  error?: string
  onConfirm: () => void
  onCancel: () => void
}

export default function VoidPanel({ open, paid, reason, onReason, busy, error, onConfirm, onCancel }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onCancel() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>作廢此單</DialogTitle>
          <DialogDescription>確認後：單據標記作廢，寫入反向明細，所有收款以反向記在今天，請把現金退還信眾。</DialogDescription>
        </DialogHeader>
        <form id="void-form" onSubmit={(e) => { e.preventDefault(); if (reason.trim() && !busy) onConfirm() }}>
          <Field>
            <FieldLabel htmlFor="vr">作廢原因（必填）</FieldLabel>
            <Input id="vr" autoFocus value={reason} onChange={(e) => onReason(e.target.value)} placeholder="例如：打錯戶" />
          </Field>
        </form>
        <ErrorAlert>{error}</ErrorAlert>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>取消</Button>
          <Button type="submit" form="void-form" variant="destructive" disabled={busy || !reason.trim()}>{busy && <Spinner />}{busy ? '處理中…' : `確認作廢並退款 ${money(paid)}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
