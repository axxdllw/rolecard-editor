import { useEffect } from 'react'
import { toast } from 'sonner'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { entriesSince } from '@/core/changelog'
import { ChangelogDialog } from './ChangelogDialog'
import {
  APP_COMMIT,
  APP_COMMITTED_AT,
  buildDate,
  fetchNewerRelease,
  IS_DESKTOP,
  notifyDesktopRelease,
  openChangelog,
  useUpdatePrefs,
  useUpdateState,
} from './updates'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** 挂在应用根部：新版本提示、更新后的改动提示、更新日志对话框 */
export function UpdateNotifier() {
  // 桌面版和开发模式下 PWA 插件不注册 Service Worker，这里拿到的是空实现
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      useUpdateState.setState({ registration })
      // 一直开着的页面每小时查一次
      setInterval(() => {
        if (navigator.onLine) registration.update().catch(() => {})
      }, HOUR)
    },
  })
  // 网页版：新版本下载好了
  useEffect(() => {
    const applyUpdate = () => {
      const waiting = useUpdateState.getState().registration?.waiting
      // 第一次打开的页面没被 Service Worker 接管，新版本会直接生效，刷新就行
      if (!waiting || !navigator.serviceWorker.controller) {
        location.reload()
        return
      }
      // 让等着的新版本接管，接管后插件会刷新页面；万一没刷新就自己刷
      void updateServiceWorker(true)
      setTimeout(() => location.reload(), 5000)
    }
    useUpdateState.setState({ needRefresh, applyUpdate: needRefresh ? applyUpdate : () => location.reload() })
    if (!needRefresh) return
    toast.info('有新版本可用', {
      id: 'app-update',
      description: '刷新页面后生效。',
      duration: Infinity,
      action: { label: '刷新', onClick: applyUpdate },
    })
  }, [needRefresh, updateServiceWorker])

  // 更新后第一次打开：列出上次打开之后的改动
  useEffect(() => {
    if (!APP_COMMIT) return
    const prefs = useUpdatePrefs.getState()
    if (prefs.lastSeenCommit === APP_COMMIT) return
    const since = prefs.lastSeenAt
    const firstVisit = !prefs.lastSeenCommit
    prefs.set({ lastSeenCommit: APP_COMMIT, lastSeenAt: APP_COMMITTED_AT })
    if (firstVisit || APP_COMMITTED_AT <= since) return
    void import('virtual:changelog').then(({ default: all }) => {
      const fresh = entriesSince(all, since)
      if (fresh.length === 0) return
      toast.success(`已更新到新版本（${buildDate()}）`, {
        id: 'app-updated',
        description: (
          <ul className="mt-1 list-disc pl-4">
            {fresh.slice(0, 3).map((e) => (
              <li key={e.hash}>{e.text}</li>
            ))}
            {fresh.length > 3 && <li className="list-none">…共 {fresh.length} 项改动</li>}
          </ul>
        ),
        duration: 20_000,
        action: { label: '看看更新了什么', onClick: () => openChangelog(since) },
      })
    })
  }, [])

  // 桌面版：每天最多查一次 GitHub 上的新版本
  useEffect(() => {
    if (!IS_DESKTOP) return
    const prefs = useUpdatePrefs.getState()
    if (!prefs.desktopAutoCheck || Date.now() - prefs.lastDesktopCheckAt < DAY) return
    const controller = new AbortController()
    fetchNewerRelease(controller.signal)
      .then((release) => {
        useUpdatePrefs.getState().set({ lastDesktopCheckAt: Date.now() })
        if (release) notifyDesktopRelease(release)
      })
      // 离线或访问不了 GitHub 时不打扰，下次启动再查
      .catch(() => {})
    return () => controller.abort()
  }, [])

  return <ChangelogDialog />
}
