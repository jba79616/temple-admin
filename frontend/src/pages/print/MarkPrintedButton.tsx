import { useState } from 'react'
import { CheckCheckIcon } from 'lucide-react'
import { print as printApi } from '@/api'
import type { Card, PrintedCard } from '@/api/types'
import { useConfirm } from '@/components/confirm'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

/** 印好才由人按，不在按「列印」時自動記：列印對話框取消、卡紙都分不出來，記錯就會漏印。 */
export function printedCardsOf(cards: Card[]): PrintedCard[] {
  return cards.map((c) => ({ recordId: c.recordId, orderItemId: c.orderItemId }))
}

export default function MarkPrintedButton({ cards, onError, size = 'sm' }: { cards: PrintedCard[]; onError: (message: string) => void; size?: 'sm' | 'default' }) {
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [marked, setMarked] = useState<number | null>(null)

  if (marked !== null) return <span className="text-sm">已標記 {marked} 張為已印</span>
  if (cards.length === 0) return null

  async function mark() {
    const ok = await confirm({ title: `這 ${cards.length} 張都印好了嗎？`, description: '標記後「只印還沒印過的」就不會再印。', confirmText: '標記為已印' })
    if (!ok) return
    setBusy(true)
    try {
      setMarked((await printApi.markCardsPrinted(cards)).marked)
    } catch (e) {
      onError(e instanceof Error ? e.message : '標記失敗')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button type="button" size={size} variant="outline" disabled={busy} onClick={mark}>
      {busy ? <Spinner /> : <CheckCheckIcon />}{busy ? '標記中…' : `已印好，標記這 ${cards.length} 張`}
    </Button>
  )
}
