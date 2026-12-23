import { TriangleAlertIcon } from 'lucide-react'
import type { HouseholdDetail } from '@/api/types'
import { ErrorAlert } from '@/components/Page'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { householdLabel } from '@/lib/householdForm'
import { money, rocYear } from '@/lib/roc'
import type { HouseholdRemoval } from './useHouseholdRemoval'

export default function DeleteHouseholdDialog({ removal, detail }: { removal: HouseholdRemoval; detail: HouseholdDetail }) {
  const { preview } = removal
  return (
    <AlertDialog open={removal.open} onOpenChange={removal.setOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>刪除整戶：{householdLabel(detail)}</AlertDialogTitle>
          <AlertDialogDescription>
            這一戶和 {preview?.memberCount ?? detail.members.length} 位成員會一起刪除，不再出現在搜尋、名冊、列印和帖子名單。
            單據與收款紀錄都保留，之後可以在「戶籍 → 已刪除的戶」復原。
          </AlertDialogDescription>
        </AlertDialogHeader>
        {preview && preview.years.length > 0 && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertTitle>這一戶已經有安燈或收款</AlertTitle>
            <AlertDescription>
              <ul>
                {preview.years.map((y) => (
                  <li key={y.year}>民國 {rocYear(y.year)} 年：安燈 {y.lanterns} 盞、收款 {y.payments} 筆（{money(y.amount)}）</li>
                ))}
              </ul>
              刪除後這些燈不會再印，收款不會退、日結不變。要退費請先作廢或更正單據。
            </AlertDescription>
          </Alert>
        )}
        <form onSubmit={(e) => { e.preventDefault(); removal.confirm() }}>
          <Field>
            <FieldLabel htmlFor="household-delete-reason">刪除原因（必填）</FieldLabel>
            <Input id="household-delete-reason" maxLength={100} autoComplete="off" value={removal.reason}
              onChange={(e) => removal.setReason(e.target.value)} placeholder="例如：重複建檔、已搬走不再安燈" />
          </Field>
        </form>
        <ErrorAlert>{removal.error}</ErrorAlert>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removal.busy}>取消</AlertDialogCancel>
          {/* 刪除中對話框要留著、失敗時顯示原因，所以不讓 Action 自己關 */}
          <AlertDialogAction variant="destructive" disabled={!removal.canConfirm} onClick={(e) => { e.preventDefault(); removal.confirm() }}>
            {removal.busy && <Spinner />}{removal.busy ? '刪除中…' : '刪除整戶'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
