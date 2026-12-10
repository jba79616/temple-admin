import type { MemberInput } from '@/api/types'
import { birthPreview, zodiacOf } from '@/lib/member'
import { rocYear } from '@/lib/roc'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export default function MemberCheck({ form, savedTaisui, currentYear }: { form: MemberInput; savedTaisui: string | null; currentYear: number }) {
  return (
    <Card size="sm">
      <CardHeader><CardTitle>核對</CardTitle><CardDescription>存檔前看一下生肖與生庚會怎麼印</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="flex flex-col gap-0.5"><span className="text-xs text-muted-foreground">生肖</span><span className="text-3xl font-bold">{zodiacOf(form.birthGanzhi)}</span></div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">民國 {rocYear(currentYear)} 年太歲</span>
          <span>{savedTaisui ? <Badge variant="warning">{savedTaisui}</Badge> : <Badge variant="secondary">儲存後顯示</Badge>}</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">生庚會印成</span>
          <span className="rounded-md bg-muted p-2.5 font-kai text-lg">{form.name}　{birthPreview(form)}</span>
        </div>
        <p className="text-xs text-muted-foreground">生辰四欄空白一律印「吉」。干支年只存兩個字，年度地支由系統算。</p>
      </CardContent>
    </Card>
  )
}
