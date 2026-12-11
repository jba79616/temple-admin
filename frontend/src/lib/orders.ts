import type { OrderView } from '../api/types'

/** 匯入單是舊系統的年度，卡早就印過，不給印。 */
export function hasCardsToPrint(order: Pick<OrderView, 'kind' | 'status' | 'items'>): boolean {
  return order.kind !== 'IMPORT' && order.status === 'ACTIVE' && order.items.some((i) => i.action === 'ADD' && !i.reversal)
}

export function orderCardsPath(orderId: number): string {
  return `/print/cards?orderId=${orderId}`
}

/** 這張單有新增八卦斗才顯示「列印本單八卦小卡」；規則同安燈卡（匯入單、作廢單不印）。 */
export function hasBaguaCardsToPrint(order: Pick<OrderView, 'kind' | 'status' | 'items'>): boolean {
  return hasCardsToPrint(order) && order.items.some((i) => i.action === 'ADD' && !i.reversal && i.lightCategory === 'BAGUA')
}

export function orderBaguaCardsPath(orderId: number): string {
  return `/print/bagua-cards?orderId=${orderId}`
}

export function householdBaguaCardsPath(householdId: number, year: number): string {
  return `/print/bagua-cards?householdId=${householdId}&year=${year}`
}
