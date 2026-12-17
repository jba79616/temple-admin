import { useEffect } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import {
  AudioLinesIcon, ChevronsUpDownIcon, FlameIcon, HistoryIcon, LogOutIcon, MailIcon, PrinterIcon, ScanLineIcon, SearchIcon, SettingsIcon, UploadIcon, UserCogIcon,
  UsersIcon, WalletIcon,
} from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { APP_NAME, appTitle, useConfig } from '@/lib/config'
import { ROLE } from '@/lib/labels'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
} from '@/components/ui/sidebar'
import HouseholdSearchBox from './HouseholdSearchBox'

interface NavItem { to: string; label: string; icon: typeof SearchIcon; active: (path: string) => boolean; admin?: boolean }

const starts = (prefix: string) => (path: string) => path === prefix || path.startsWith(`${prefix}/`)

const WORK: NavItem[] = [
  // 戶頁、成員、單據都算在櫃台底下
  { to: '/', label: '櫃台', icon: SearchIcon, active: (p) => p === '/' || /^\/(households|members|orders)(\/|$)/.test(p) },
  { to: '/registry', label: '戶籍', icon: UsersIcon, active: starts('/registry') },
  { to: '/closing', label: '收款與日結', icon: WalletIcon, active: starts('/closing') },
  { to: '/print', label: '列印', icon: PrinterIcon, active: starts('/print') },
  { to: '/scan', label: '掃描匯入', icon: ScanLineIcon, active: starts('/scan') },
  { to: '/mailing', label: '帖子名單', icon: MailIcon, active: starts('/mailing') },
  { to: '/chant', label: '頌經錄音', icon: AudioLinesIcon, active: starts('/chant') },
]

const ADMIN: NavItem[] = [
  { to: '/light-types', label: '燈種與價格', icon: FlameIcon, active: starts('/light-types') },
  { to: '/settings', label: '設定', icon: SettingsIcon, active: starts('/settings') },
  { to: '/users', label: '使用者', icon: UserCogIcon, active: starts('/users'), admin: true },
  { to: '/audit', label: '稽核', icon: HistoryIcon, active: starts('/audit'), admin: true },
  { to: '/import', label: '舊資料匯入', icon: UploadIcon, active: starts('/import'), admin: true },
]

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const { pathname } = useLocation()
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((it) => (
            <SidebarMenuItem key={it.to}>
              <SidebarMenuButton asChild isActive={it.active(pathname)} tooltip={it.label}>
                <Link to={it.to} aria-current={it.active(pathname) ? 'page' : undefined}><it.icon /><span>{it.label}</span></Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

function UserMenu() {
  const { me, logout } = useAuth()
  const { isMobile } = useSidebar()
  const name = me?.displayName ?? ''
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              <Avatar className="size-8 rounded-lg"><AvatarFallback className="rounded-lg bg-primary/10 text-primary">{name.slice(0, 1)}</AvatarFallback></Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{name}</span>
                <span className="truncate text-xs text-muted-foreground">{me ? ROLE[me.role] : ''}</span>
              </div>
              <ChevronsUpDownIcon className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? 'top' : 'right'} align="end" className="min-w-48">
            <DropdownMenuLabel className="font-normal">{name} · {me ? ROLE[me.role] : ''}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { logout() }}><LogOutIcon />登出</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function AppSidebar() {
  const { me } = useAuth()
  const { templeName, yearLabel } = useConfig()
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const isAdmin = me?.role === 'ADMIN'
  // 手機上側邊欄是抽屜，點了選項換頁後自動收起
  useEffect(() => { setOpenMobile(false) }, [pathname, setOpenMobile])
  useEffect(() => { document.title = appTitle(templeName) }, [templeName])
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={appTitle(templeName)}>
              <Link to="/">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><FlameIcon className="size-4" /></div>
                <div className="grid flex-1 text-left leading-tight">
                  {/* 沒設定宮名時大字就是系統名稱，小字只留年份，免得「祈安錄 / 祈安錄 · 116 年」重複 */}
                  <span className="truncate font-semibold">{templeName || APP_NAME}</span>
                  <span className="truncate text-xs text-muted-foreground">{templeName ? `${APP_NAME} · ${yearLabel}` : yearLabel}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavGroup label="櫃台作業" items={WORK} />
        <NavGroup label="管理" items={ADMIN.filter((it) => !it.admin || isAdmin)} />
      </SidebarContent>
      <SidebarFooter><UserMenu /></SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

/** 「/」跳到搜尋：櫃台首頁是大搜尋框，其他頁是頁首的搜尋框。 */
function useSlashToSearch() {
  const navigate = useNavigate()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable], [role=dialog]')) return
      e.preventDefault()
      const search = (document.getElementById('q') ?? document.getElementById('hq')) as HTMLInputElement | null
      if (search && search.offsetParent !== null) { search.focus(); search.select() } else navigate('/')
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navigate])
}

export default function Layout() {
  const { yearLabel, loadError, reload } = useConfig()
  const { pathname } = useLocation()
  useSlashToSearch()
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-backdrop-filter:bg-background/80 sm:px-4">
          <SidebarTrigger className="-ml-1" aria-label="開關側邊選單" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <Badge variant="secondary" className="hidden h-6 text-xs sm:inline-flex">年度 {yearLabel}</Badge>
          {pathname !== '/' && (
            <div className="ml-auto w-full max-w-80 min-w-0 flex-1 sm:flex-none">
              <HouseholdSearchBox id="hq" label="搜尋戶（隨時換戶）" placeholder="找戶：姓名、地址、電話" shortcut />
            </div>
          )}
        </header>
        {loadError && (
          <Alert variant="destructive" className="mx-4 mt-4 w-auto">
            <AlertTitle>讀不到系統設定（年度、寺廟名稱），畫面可能顯示錯的年度</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {loadError}
              <Button type="button" size="sm" variant="outline" onClick={() => reload().catch(() => {})}>重試</Button>
            </AlertDescription>
          </Alert>
        )}
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}
