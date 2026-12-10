import type { OrderView } from '../../api/types'
import HouseholdSearchBox from '../../components/HouseholdSearchBox'
import { hasCardsToPrint, orderCardsPath } from '../../lib/orders'
import { paymentsText } from '../../lib/registration'
import { money } from '../../lib/roc'

/** 存檔並收款成功：可印本單安燈卡，旁邊直接是找下一戶的搜尋框，游標已經在框裡，打字就能換戶。 */
export default function SavedBanner({ order }: { order: OrderView }) {
  return (
    <section className="banner banner-ok" aria-live="polite">
      <div className="kv">
        <strong>已存檔並收款：單號 #{order.id}</strong>
        <span className="small">應收 {money(order.totalDue)}，{paymentsText(order)}</span>
      </div>
      <div className="row" style={{ marginLeft: 'auto', alignItems: 'center' }}>
        {hasCardsToPrint(order) && (
          <a className="btn" href={orderCardsPath(order.id)} target="_blank" rel="noreferrer">列印本單安燈卡</a>
        )}
        <div className="next-search">
          <HouseholdSearchBox id="next-q" label="找下一戶" placeholder="下一戶：姓名、地址、電話或戶號" autoFocus />
        </div>
      </div>
    </section>
  )
}
