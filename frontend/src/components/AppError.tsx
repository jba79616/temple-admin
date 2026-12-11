import { useRouteError } from 'react-router'
import { RotateCwIcon } from 'lucide-react'
import { isChunkLoadError } from '@/lib/lazyPage'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

/** 路由層的錯誤畫面，取代 React Router 預設的英文錯誤頁。 */
export default function AppError() {
  const error = useRouteError()
  const stale = isChunkLoadError(error)
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <Alert variant="destructive">
        <AlertTitle>{stale ? '系統已更新，請重新整理' : '畫面出錯了，請重新整理'}</AlertTitle>
        <AlertDescription>
          {stale ? '這個分頁還是更新前的版本，重新整理就會載入新版。' : '重新整理後再試一次；一直發生請記下剛剛做了什麼，告訴管理員。'}
          {!stale && error instanceof Error && <span className="mt-1 block text-xs break-all">{error.message}</span>}
        </AlertDescription>
      </Alert>
      <div><Button type="button" onClick={() => window.location.reload()}><RotateCwIcon />重新整理</Button></div>
    </div>
  )
}
