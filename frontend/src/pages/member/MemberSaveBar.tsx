import { Link } from 'react-router'
import { ArrowRightLeftIcon, CheckIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

interface Props {
  householdId: number
  dirty: boolean
  saving: boolean
  canSave: boolean
  savedAt: string
  onSave: () => void
  onMove: () => void
  onRemove: () => void
}

export default function MemberSaveBar({ householdId, dirty, saving, canSave, savedAt, onSave, onMove, onRemove }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-4">
      <Button type="button" onClick={onSave} disabled={!canSave}>{saving && <Spinner />}{saving ? '儲存中…' : '儲存'}</Button>
      <Button asChild variant="outline"><Link to={`/households/${householdId}`}>{dirty ? '取消' : '回戶頁'}</Link></Button>
      {dirty
        ? <span className="text-sm font-medium text-warning-foreground">有未儲存的修改</span>
        : savedAt && <span className="flex items-center gap-1 text-sm font-semibold text-success-foreground"><CheckIcon className="size-4" />已儲存 {savedAt}</span>}
      <div className="ml-auto flex gap-2">
        <Button type="button" variant="outline" onClick={onMove}><ArrowRightLeftIcon />移到別戶</Button>
        <Button type="button" variant="destructive" onClick={onRemove}><Trash2Icon />刪除此成員</Button>
      </div>
    </div>
  )
}
