import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowLeftIcon, Trash2Icon, UserCheckIcon } from 'lucide-react'
import { toast } from 'sonner'
import { duplicates, households } from '@/api'
import type { DuplicateGroup, DuplicatePerson, HouseholdDetail, MemberView } from '@/api/types'
import { Pager } from '@/components/DataTable'
import { DesktopOnly, MobileItem, MobileList } from '@/components/MobileList'
import { ErrorAlert, Page, PageLoading } from '@/components/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { DUPLICATE_LEVEL, isSameHousehold, reasonTexts } from '@/lib/duplicates'
import { otherMembers } from '@/lib/member'
import { rocYear } from '@/lib/roc'
import DeletePanel from './member/DeletePanel'
import { useMemberRemoval } from './member/useMemberRemoval'

const PAGE_SIZE = 10
const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

interface Removing { member: MemberView; household: HouseholdDetail }

/** 沿用成員頁的刪除對話框（原因必填、戶長要指定新戶長），一掛上來就打開。 */
function RemoveMember({ target: { member, household }, onClose, onDeleted }: { target: Removing; onClose: () => void; onDeleted: () => void }) {
  const others = otherMembers(household, member)
  const needsNewHead = member.head && others.length > 0
  const removal = useMemberRemoval(member, needsNewHead, onDeleted)
  return (
    <DeletePanel name={`${member.name}（戶 ${household.householdNumber}）`} newHeadCandidates={needsNewHead ? others : null}
      removal={{ ...removal, open: true, setOpen: (open) => { if (!open) onClose() } }} />
  )
}

function GroupCard({ group, busy, onDismiss, onRemove }: {
  group: DuplicateGroup; busy: boolean; onDismiss: () => void; onRemove: (p: DuplicatePerson) => void
}) {
  const years = group.people[0].lanterns.map((l) => l.year)
  const lit = (p: DuplicatePerson, year: number) => p.lanterns.find((l) => l.year === year)?.lanterns.join('、') || '沒有'
  const householdLink = (p: DuplicatePerson) => (
    <Link to={`/households/${p.householdId}`} className="font-bold text-primary tabular-nums hover:underline" aria-label={`開啟戶 ${p.householdNumber}`}>{p.householdNumber}</Link>
  )
  const removeButton = (p: DuplicatePerson) => (
    <Button type="button" size="sm" variant="outline" className="text-destructive" disabled={busy} aria-label={`刪除戶 ${p.householdNumber} 的 ${p.name}`} onClick={() => onRemove(p)}>
      <Trash2Icon />刪除這筆
    </Button>
  )
  return (
    <Card className="gap-0 overflow-hidden py-0" role="region" aria-label={`疑似重複：${group.people[0].name}`} data-duplicate-group="">
      <CardHeader className="border-b px-4 py-3 [.border-b]:pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {group.people[0].name}
          <Badge variant={group.level === 'LIKELY' ? 'warning' : 'secondary'}>{DUPLICATE_LEVEL[group.level]}</Badge>
          <Badge variant="outline">{isSameHousehold(group) ? '同一戶' : '不同戶'}</Badge>
        </CardTitle>
        <CardDescription>{reasonTexts(group).map((t) => <div key={t}>{t}</div>)}</CardDescription>
        <CardAction>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onDismiss}><UserCheckIcon />不是重複</Button>
        </CardAction>
      </CardHeader>
      <DesktopOnly>
        <Table className="min-w-[900px]">
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              {['戶號', '姓名', '戶長', '地址', '生辰', ...years.map((y) => `${rocYear(y)} 年安燈`), ''].map((h, i) => (
                <TableHead key={i} className="text-xs text-muted-foreground first:pl-4">{h || <span className="sr-only">動作</span>}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {group.people.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="w-16 pl-4">{householdLink(p)}</TableCell>
                <TableCell><span className="flex items-center gap-1.5"><Link to={`/members/${p.id}`} className="font-semibold text-primary hover:underline">{p.name}</Link>{p.head && <Badge variant="secondary">戶長</Badge>}</span></TableCell>
                <TableCell>{p.headName ?? '—'}</TableCell>
                <TableCell className="min-w-56 whitespace-normal">{`${p.cityDistrict}${p.address}` || '—'}</TableCell>
                <TableCell>{p.birthText}</TableCell>
                {years.map((y) => <TableCell key={y} className="whitespace-normal">{lit(p, y)}</TableCell>)}
                <TableCell className="pr-4 text-right">{removeButton(p)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DesktopOnly>
      <MobileList label={`${group.people[0].name} 的重複資料`}>
        {group.people.map((p) => (
          <MobileItem key={p.id} right={removeButton(p)}
            title={<span className="flex flex-wrap items-center gap-1.5">戶 {householdLink(p)}<Link to={`/members/${p.id}`} className="text-primary hover:underline">{p.name}</Link>{p.head && <Badge variant="secondary">戶長</Badge>}</span>}
            meta={[`戶長 ${p.headName ?? '—'}`, p.birthText]}>
            <div>{`${p.cityDistrict}${p.address}` || '沒有地址'}</div>
            {years.map((y) => <div key={y}>{rocYear(y)} 年安燈：{lit(p, y)}</div>)}
          </MobileItem>
        ))}
      </MobileList>
    </Card>
  )
}

export default function DuplicatesPage() {
  const [params, setParams] = useSearchParams()
  const levelParam = params.get('level')
  const level = levelParam === 'LIKELY' || levelParam === 'POSSIBLE' ? levelParam : 'all'
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<Removing | null>(null)

  const load = useCallback(async () => {
    try {
      setGroups(await duplicates.groups())
    } catch (e) {
      setError(messageOf(e, '讀取失敗'))
    }
  }, [])
  useEffect(() => { load() }, [load])

  if (!groups) return <PageLoading error={error} />

  const count = (l: string) => groups.filter((g) => l === 'all' || g.level === l).length
  const shown = groups.filter((g) => level === 'all' || g.level === level)
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  // 處理掉最後一頁的最後一組時退回前一頁
  const page = Math.min(Math.max(0, Number(params.get('page') ?? 0) || 0), pages - 1)
  const set = (nextLevel: string, nextPage: number) => setParams({ level: nextLevel, page: String(nextPage) }, { replace: true })

  async function run(action: () => Promise<void>, fallback: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(messageOf(e, fallback))
      await load()
    } finally {
      setBusy(false)
    }
  }

  const undo = (memberIds: number[]) => duplicates.undoDismiss(memberIds).then(load).catch((e) => setError(messageOf(e, '復原失敗')))

  const dismiss = (g: DuplicateGroup) => run(async () => {
    const memberIds = await duplicates.dismiss(g.key)
    await load()
    toast.success(`${g.people[0].name} 已標記不是重複`, { description: '有人改了資料才會再列出來', duration: 10_000, action: { label: '復原', onClick: () => { undo(memberIds) } } })
  }, '標記失敗')

  const startRemove = (p: DuplicatePerson) => run(async () => {
    const household = await households.get(p.householdId)
    const member = household.members.find((m) => m.id === p.id)
    if (!member) throw new Error('這位成員剛剛已經刪除或移到別戶，清單已更新')
    setRemoving({ member, household })
  }, '讀取失敗')

  function deleted({ member, household }: Removing) {
    setRemoving(null)
    toast.success(`已刪除戶 ${household.householdNumber} 的 ${member.name}`, { description: '可以在那一戶的「已刪除成員」復原' })
    load()
  }

  const pager = shown.length > PAGE_SIZE && <Pager page={page} pages={pages} total={shown.length} onPage={(n) => set(level, n)} />

  return (
    <Page title="疑似重複" description="姓名相同，而且生辰或地址也相同的在籍成員。請看過再決定刪掉哪一筆，系統不會自動合併。"
      actions={<Button asChild variant="outline"><Link to="/registry"><ArrowLeftIcon />回戶籍</Link></Button>}>
      <ToggleGroup type="single" variant="outline" value={level} onValueChange={(v) => { if (v) set(v, 0) }} aria-label="篩選">
        <ToggleGroupItem value="all" className="px-3">全部（{count('all')}）</ToggleGroupItem>
        <ToggleGroupItem value="LIKELY" className="px-3">很可能（{count('LIKELY')}）</ToggleGroupItem>
        <ToggleGroupItem value="POSSIBLE" className="px-3">可能（{count('POSSIBLE')}）</ToggleGroupItem>
      </ToggleGroup>
      <ErrorAlert>{error}</ErrorAlert>
      {shown.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>沒有疑似重複的人</EmptyTitle>
            <EmptyDescription>標記過「不是重複」的不會列出來，資料有改才會再出現。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((g) => (
        <GroupCard key={g.key} group={g} busy={busy} onDismiss={() => dismiss(g)} onRemove={startRemove} />
      ))}
      {pager}
      {removing && <RemoveMember key={removing.member.id} target={removing} onClose={() => setRemoving(null)} onDeleted={() => deleted(removing)} />}
    </Page>
  )
}
