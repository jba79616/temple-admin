import { CircleCheckIcon, PrinterIcon } from 'lucide-react'
import type { OrderView } from '@/api/types'
import HouseholdSearchBox from '@/components/HouseholdSearchBox'
import { hasBaguaCardsToPrint, hasCardsToPrint, orderBaguaCardsPath, orderCardsPath } from '@/lib/orders'
import { paymentsText } from '@/lib/registration'
import { money } from '@/lib/roc'
import { Button } from '@/components/ui/button'

/** 存檔並收款成功：可印本單安燈卡（有新增八卦斗時還有八卦小卡），旁邊直接是找下一戶的搜尋框，游標已經在框裡，打字就能換戶。 */
export default function SavedBanner({ order }: { order: OrderView }) {
  return (
    <section aria-live="polite" className="flex flex-wrap items-center gap-4 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-success-foreground">
      <CircleCheckIcon className="size-5 shrink-0" />
      <div className="flex min-w-0 flex-col">
        <strong>已存檔並收款：單號 #{order.id}</strong>
        <span className="text-sm">應收 {money(order.totalDue)}，{paymentsText(order)}</span>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {hasCardsToPrint(order) && (
          <Button asChild><a href={orderCardsPath(order.id)} target="_blank" rel="noreferrer"><PrinterIcon />列印本單安燈卡</a></Button>
        )}
        {hasBaguaCardsToPrint(order) && (
          <Button asChild variant="outline"><a href={orderBaguaCardsPath(order.id)} target="_blank" rel="noreferrer"><PrinterIcon />列印本單八卦小卡</a></Button>
        )}
        <div className="w-80 max-w-full">
          <HouseholdSearchBox id="next-q" label="找下一戶" placeholder="下一戶：姓名、地址、電話或戶號" autoFocus className="border-success/40" />
        </div>
      </div>
    </section>
  )
}
