import { useCallback, useRef, useState } from 'react'
import { duplicates } from '@/api'
import type { DuplicateCheckPerson, DuplicateMatch } from '@/api/types'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

/**
 * 新增、修改成員存檔前的提醒：已經有同姓名＋同生辰（年月日）的在籍成員時跳對話框。
 * confirmSave 回傳要不要繼續存；只是提醒，沒有重複、生辰沒填齊或查詢失敗都直接回 true，不擋存檔。
 */
export function useDuplicateWarning() {
  const [matches, setMatches] = useState<DuplicateMatch[]>([])
  const [open, setOpen] = useState(false)
  const resolver = useRef<((ok: boolean) => void) | null>(null)

  const confirmSave = useCallback(async (people: DuplicateCheckPerson[], memberId?: number): Promise<boolean> => {
    const complete = people.filter((p) => p.name.trim() && p.birthGanzhi && p.birthMonth && p.birthDay)
      .map(({ name, birthGanzhi, birthMonth, birthMonthIsLeap, birthDay }) => ({ name, birthGanzhi, birthMonth, birthMonthIsLeap, birthDay }))
    if (complete.length === 0) return true
    let found: DuplicateMatch[]
    try {
      found = await duplicates.check(complete, memberId)
    } catch {
      return true
    }
    if (found.length === 0) return true
    setMatches(found)
    setOpen(true)
    return new Promise<boolean>((resolve) => { resolver.current = resolve })
  }, [])

  // 按鈕與 Esc 都會走到這裡，只算第一次；內容留著，關閉動畫才不會閃成空的
  const close = (ok: boolean) => {
    resolver.current?.(ok)
    resolver.current = null
    setOpen(false)
  }

  const dialog = (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) close(false) }}>
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>可能重複：已經有同姓名、同生辰的人</AlertDialogTitle>
          <AlertDialogDescription>請先看看是不是同一個人。確定不是，或要先留著，可以照樣存檔。</AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-md border text-sm" aria-label="可能重複的人">
          {matches.flatMap((m, i) => m.people.map((p) => (
            <li key={`${i}-${p.id}`} className="flex flex-col gap-0.5 px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-semibold">{p.name}</span>
                <a href={`/households/${p.householdId}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                  戶 {p.householdNumber}{p.headName && `（戶長 ${p.headName}）`}
                </a>
              </div>
              <span className="text-xs text-muted-foreground">{p.birthText}</span>
              <span className="text-xs text-muted-foreground">{p.cityDistrict}{p.address || '（沒有地址）'}</span>
            </li>
          )))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => close(false)}>返回修改</AlertDialogCancel>
          <AlertDialogAction onClick={() => close(true)}>仍要存檔</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { confirmSave, dialog }
}
