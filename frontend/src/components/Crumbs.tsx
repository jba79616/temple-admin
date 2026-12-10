import { Fragment } from 'react'
import { Link } from 'react-router'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'

export interface Crumb { to?: string; label: string }

/** 櫃台底下每一頁最上面的麵包屑：「櫃台 › 戶 5 李國華 › 改生辰資料：李國華」，每一層可點回去。 */
export default function Crumbs({ items }: { items: Crumb[] }) {
  return (
    <Breadcrumb aria-label="所在位置">
      <BreadcrumbList>
        <BreadcrumbItem><BreadcrumbLink asChild><Link to="/">櫃台</Link></BreadcrumbLink></BreadcrumbItem>
        {items.map((it, i) => (
          <Fragment key={i}>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              {it.to ? <BreadcrumbLink asChild><Link to={it.to}>{it.label}</Link></BreadcrumbLink> : <BreadcrumbPage>{it.label}</BreadcrumbPage>}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
