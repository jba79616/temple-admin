import { useRef } from 'react'
import type { DaySummary } from '@/api/types'
import { useConfirm } from '@/components/confirm'
import { cashDifference, cashError, confirmLargeDifference, differenceHint, differenceText, parseCash } from '@/lib/closing'
import { money, rocDate } from '@/lib/roc'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

interface Props {
  summary: DaySummary
  confirmNote: string
  counted: string
  onCounted: (value: string) => void
  note: string
  onNote: (value: string) => void
  closing: boolean
  onClose: () => void
}

/**
 * 日結：輸入實點現金，即時算長短款；「完成日結」先跳確認框，差額太大再多問一次。
 * 日結後當天不能再開單收款，所以跟舊版一樣要按按鈕：實點欄按 Enter 不會日結，確認框的焦點預設在「取消」，Enter、Enter 不會誤觸。
 */
export default function CloseForm({ summary, confirmNote, counted, onCounted, note, onNote, closing, onClose }: Props) {
  const confirm = useConfirm()
  const countedNum = parseCash(counted)
  const diff = cashDifference(countedNum, summary.systemCash)
  const countedError = cashError(counted, summary.systemCash)
  const canClose = countedNum !== null && countedError === null && !summary.closed
  const countedInput = useRef<HTMLInputElement>(null)

  async function start() {
    if (!canClose || countedNum === null) return
    const ok = await confirm({
      title: `確認日結 ${rocDate(summary.date)}？`,
      description: `實點 ${money(countedNum)}，系統合計 ${money(summary.systemCash)}，${differenceText(diff)}。\n${confirmNote}日結後今天的單不能再作廢，補登也只能入帳在明天以後。`,
      confirmText: '確認日結',
      destructive: true,
    })
    if (!ok) return
    if (!(await confirmLargeDifference(countedNum, summary.systemCash, (message) => confirm({ title: '差額很大，再確認一次', description: message, destructive: true })))) {
      countedInput.current?.focus()
      return
    }
    onClose()
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">日結</CardTitle><CardDescription>數完抽屜的現金後輸入</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Field data-invalid={!!countedError || undefined}>
          <FieldLabel htmlFor="cc">實點現金</FieldLabel>
          <Input id="cc" ref={countedInput} className="h-12 text-right text-xl tabular-nums md:text-xl" inputMode="numeric" value={counted} disabled={summary.closed}
            placeholder="數完抽屜後輸入" aria-invalid={!!countedError} onChange={(e) => onCounted(e.target.value)} />
        </Field>
        <div className="divide-y text-sm">
          <div className="flex justify-between py-2"><span>系統合計</span><span className="tabular-nums">{money(summary.systemCash)}</span></div>
          <div className={cn('flex justify-between py-2 text-lg font-bold', diff === null || diff === 0 ? 'text-success-foreground' : 'text-destructive')}>
            <span>長短款</span><span className="tabular-nums">{differenceText(diff)}</span>
          </div>
        </div>
        {countedError ? <FieldError>{countedError}</FieldError> : <FieldDescription>{differenceHint(diff)}</FieldDescription>}
        <Field>
          <FieldLabel htmlFor="nt">備註</FieldLabel>
          <Input id="nt" value={note} disabled={summary.closed} onChange={(e) => onNote(e.target.value)} />
        </Field>
      </CardContent>
      <CardFooter>
        <Button type="button" size="lg" className="h-12 w-full text-base" disabled={!canClose || closing} onClick={start}>{closing && <Spinner />}{closing ? '處理中…' : '完成日結'}</Button>
      </CardFooter>
    </Card>
  )
}
