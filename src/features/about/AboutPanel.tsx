import { RefreshCwIcon, ScrollTextIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import {
  checkWebUpdate,
  fetchNewerRelease,
  IS_DESKTOP,
  notifyDesktopRelease,
  openChangelog,
  useUpdatePrefs,
  useUpdateState,
  versionLabel,
} from './updates'

/** 设置页「关于」：版本号、更新日志、检查更新 */
export function AboutPanel() {
  const needRefresh = useUpdateState((s) => s.needRefresh)
  const applyUpdate = useUpdateState((s) => s.applyUpdate)
  const autoCheck = useUpdatePrefs((s) => s.desktopAutoCheck)
  const setPrefs = useUpdatePrefs((s) => s.set)
  const [checking, setChecking] = useState(false)

  const check = async () => {
    setChecking(true)
    try {
      if (IS_DESKTOP) {
        const release = await fetchNewerRelease()
        setPrefs({ lastDesktopCheckAt: Date.now() })
        if (release) notifyDesktopRelease(release)
        else toast.success('已经是最新版本')
      } else {
        const result = await checkWebUpdate()
        if (result === 'found') toast.info('发现新版本，下载好后会提示刷新')
        else if (result === 'none') toast.success('已经是最新版本')
        else toast.info('当前页面没有启用离线缓存，刷新页面就是最新版本')
      }
    } catch (error) {
      toast.error(`检查更新失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        当前版本 <span className="font-mono">{versionLabel()}</span>
        <span className="text-muted-foreground">（{IS_DESKTOP ? '桌面版' : '网页版'}）</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => openChangelog()}>
          <ScrollTextIcon /> 更新日志
        </Button>
        {needRefresh ? (
          <Button size="sm" onClick={applyUpdate}>
            <RefreshCwIcon /> 刷新到新版本
          </Button>
        ) : (
          <Button variant="outline" size="sm" onClick={check} disabled={checking}>
            <RefreshCwIcon className={cn(checking && 'animate-spin')} /> 检查更新
          </Button>
        )}
      </div>
      {IS_DESKTOP && (
        <label className="flex items-center gap-2 text-sm">
          <Switch size="sm" checked={autoCheck} onCheckedChange={(v) => setPrefs({ desktopAutoCheck: v })} />
          启动时自动检查新版本
          <span className="text-xs text-muted-foreground">（每天最多一次，只向 GitHub 查询版本号）</span>
        </label>
      )}
    </div>
  )
}
