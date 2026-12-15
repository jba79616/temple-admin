import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { configs as configsApi } from '../api'
import type { ConfigView } from '../api/types'
import { ganzhiOfYear, rocYear } from './roc'

interface ConfigState {
  configs: ConfigView[]
  /** 第一次讀設定成功過；列印頁要等它，才不會先用預設值畫出來（伺服器轉 PDF 會抓到還沒套設定的版面） */
  loaded: boolean
  loadError: string
  currentYear: number
  /** 宮名；沒設定是空字串，畫面自己改顯示系統名稱 */
  templeName: string
  yearLabel: string
  reload: () => Promise<void>
}

/** 系統名稱。宮名另外存在設定 temple_name，沒設定時只顯示系統名稱。 */
export const APP_NAME = '祈安錄'

/** 瀏覽器分頁標題：有宮名是「祈安錄｜○○宮」，沒有就只寫「祈安錄」。列印頁另外用報表名稱當標題。 */
export function appTitle(templeName: string): string {
  return templeName ? `${APP_NAME}｜${templeName}` : APP_NAME
}

const ConfigContext = createContext<ConfigState | null>(null)

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [configs, setConfigs] = useState<ConfigView[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')

  const reload = useCallback(async () => {
    try {
      setConfigs(await configsApi.list())
      setLoaded(true)
      setLoadError('')
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : '讀取設定失敗')
      throw e
    }
  }, [])

  useEffect(() => {
    reload().catch(() => {})
  }, [reload])

  const value = useMemo(() => {
    const get = (key: string) => configs.find((c) => c.key === key)?.value ?? ''
    const currentYear = Number(get('current_year')) || new Date().getFullYear()
    return {
      configs,
      loaded,
      loadError,
      currentYear,
      templeName: get('temple_name').trim(),
      yearLabel: `民國 ${rocYear(currentYear)} 年 ${ganzhiOfYear(currentYear)}`,
      reload,
    }
  }, [configs, loaded, loadError, reload])

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>
}

export function useConfig(): ConfigState {
  const ctx = useContext(ConfigContext)
  if (!ctx) throw new Error('useConfig 必須在 ConfigProvider 內使用')
  return ctx
}
