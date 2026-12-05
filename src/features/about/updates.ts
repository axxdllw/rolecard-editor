/**
 * 版本号、新版本提示和更新日志的状态。
 *
 * - 网页版：Service Worker 下载好新版本后提示刷新（见 UpdateNotifier）。
 * - 桌面版：每天最多一次查 GitHub 上最新发布的版本，可在设置里关掉。
 * - 两边都会记住上次打开的提交，更新后第一次打开时列出这之后的改动。
 */
import { toast } from 'sonner'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { compareVersions } from '@/core/changelog'

export const APP_VERSION = __APP_VERSION__
export const APP_COMMIT = __APP_COMMIT__
export const APP_COMMITTED_AT = __APP_COMMITTED_AT__
export const IS_DESKTOP = !!import.meta.env.TAURI_ENV_PLATFORM
export const REPO = 'axxdllw/rolecard-editor'
export const REPO_URL = `https://github.com/${REPO}`

/** 当前版本的提交日期 YYYY-MM-DD，没有 git 信息时为空 */
export function buildDate(): string {
  if (!APP_COMMITTED_AT) return ''
  const d = new Date(APP_COMMITTED_AT * 1000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 如 `v0.1.0 · 2026-12-05 · ccdf30b` */
export function versionLabel(): string {
  return [`v${APP_VERSION}`, buildDate(), APP_COMMIT].filter(Boolean).join(' · ')
}

interface UpdatePrefs {
  /** 上次打开的版本，用来判断是不是刚更新过 */
  lastSeenCommit: string
  /** 上次打开的版本的提交时间（秒） */
  lastSeenAt: number
  /** 桌面版：启动时自动检查新版本 */
  desktopAutoCheck: boolean
  lastDesktopCheckAt: number
  set: (patch: Partial<Omit<UpdatePrefs, 'set'>>) => void
}

export const useUpdatePrefs = create<UpdatePrefs>()(
  persist(
    (set) => ({
      lastSeenCommit: '',
      lastSeenAt: 0,
      desktopAutoCheck: true,
      lastDesktopCheckAt: 0,
      set: (patch) => set(patch),
    }),
    { name: 'rce-updates' },
  ),
)

interface UpdateState {
  /** 网页版：新版本已下载好，等用户刷新 */
  needRefresh: boolean
  registration: ServiceWorkerRegistration | null
  /** 换到新版本并刷新页面 */
  applyUpdate: () => void
  /** 更新日志对话框：null 为关闭；数字表示标出这个时间（秒）之后的改动，0 不标 */
  changelogSince: number | null
}

export const useUpdateState = create<UpdateState>(() => ({
  needRefresh: false,
  registration: null,
  applyUpdate: () => location.reload(),
  changelogSince: null,
}))

export const openChangelog = (since = 0) => useUpdateState.setState({ changelogSince: since })
export const closeChangelog = () => useUpdateState.setState({ changelogSince: null })

/** 网页版手动检查：让 Service Worker 去服务器比一下 */
export async function checkWebUpdate(): Promise<'found' | 'none' | 'unsupported'> {
  const { registration, needRefresh } = useUpdateState.getState()
  if (needRefresh) return 'found'
  if (!registration) return 'unsupported'
  await registration.update()
  return registration.installing || registration.waiting ? 'found' : 'none'
}

export interface ReleaseInfo {
  version: string
  url: string
}

/** 桌面版：查 GitHub 上最新发布的版本，比当前版本新时返回它 */
export async function fetchNewerRelease(signal?: AbortSignal): Promise<ReleaseInfo | null> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    signal,
  })
  // 还没有正式发布过
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`GitHub 返回 ${res.status}`)
  const data = (await res.json()) as { tag_name?: string; html_url?: string }
  const tag = data.tag_name ?? ''
  if (!tag || compareVersions(tag, APP_VERSION) <= 0) return null
  return { version: tag.replace(/^v/i, ''), url: data.html_url || `${REPO_URL}/releases/latest` }
}

export function notifyDesktopRelease(release: ReleaseInfo) {
  toast.info(`桌面版有新版本 v${release.version}`, {
    id: 'desktop-release',
    description: `当前是 v${APP_VERSION}，下载新版安装即可，数据会保留。`,
    duration: Infinity,
    action: { label: '去下载', onClick: () => void openExternal(release.url) },
  })
}

/** 用系统浏览器打开（桌面版的 webview 不会自己开新窗口） */
export async function openExternal(url: string) {
  if (IS_DESKTOP) {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(url)
  } else {
    window.open(url, '_blank', 'noopener')
  }
}
