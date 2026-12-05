/**
 * 更新日志：构建时从 git 提交记录生成，只留用户看得到的改动（新功能 / 修复 / 优化）。
 *
 * 提交标题的格式是 `type(scope): 描述`，这里去掉前缀、把模块名换成中文。
 * 网页版每次推送都会重新部署，所以「这次更新了什么」按提交时间判断，不看版本号。
 */

export type ChangeType = 'feat' | 'fix' | 'perf'

export interface ChangelogEntry {
  /** 短提交号 */
  hash: string
  /** 提交时间（秒） */
  time: number
  /** 提交日期 YYYY-MM-DD（按提交者时区） */
  date: string
  type: ChangeType
  /** 模块中文名，认不出的模块为空 */
  scope: string
  text: string
}

/** 交给 `git log --format=` 的格式：字段用 \x1f 分隔，每条以 \x1e 结尾 */
export const GIT_LOG_FORMAT = '%h%x1f%ct%x1f%cs%x1f%s%x1e'

export const CHANGE_TYPE_LABELS: Record<ChangeType, string> = {
  feat: '新功能',
  fix: '修复',
  perf: '优化',
}

const SCOPE_LABELS: Record<string, string> = {
  ai: 'AI',
  app: '界面',
  ui: '界面',
  book: '电子书',
  card: '角色卡',
  deps: '依赖体检',
  desktop: '桌面版',
  editor: '编辑页',
  library: '卡库',
  lorebook: '世界书',
  worldbook: '世界书',
  novel: '小说转卡',
  originals: '原件对比',
  preview: '提示词预览',
  pwa: '离线使用',
  'quick-edit': '快捷修改',
  regex: '正则',
  render: '美化预览',
  scripts: '酒馆助手脚本',
  settings: '设置',
  storage: '存储',
  versions: '版本对比',
  about: '版本与更新',
}

/** 这些模块的改动用户感知不到（内部逻辑、介绍页、部署） */
const HIDDEN_SCOPES = new Set(['core', 'site', 'deploy', 'ci', 'test', 'git'])

const SUBJECT_RE = /^(feat|fix|perf)(?:\(([^)]*)\))?!?:\s*(.+)$/

/** 解析一条提交标题；不是面向用户的改动时返回 null */
export function parseCommitSubject(subject: string): Pick<ChangelogEntry, 'type' | 'scope' | 'text'> | null {
  const match = SUBJECT_RE.exec(subject.trim())
  if (!match) return null
  const [, type, rawScope = '', text] = match
  const scopes = rawScope
    .split(/[,/]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  if (scopes.length > 0 && scopes.every((s) => HIDDEN_SCOPES.has(s))) return null
  const scope = scopes.map((s) => SCOPE_LABELS[s]).find(Boolean) ?? ''
  return { type: type as ChangeType, scope, text: text.trim() }
}

/** 解析 `git log --format=GIT_LOG_FORMAT` 的输出，按原顺序（新的在前） */
export function parseGitLog(raw: string, limit = Infinity): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  for (const record of raw.split('\x1e')) {
    if (entries.length >= limit) break
    const fields = record.replace(/^\s+/, '').split('\x1f')
    if (fields.length < 4) continue
    const [hash, time, date, subject] = fields
    const parsed = parseCommitSubject(subject)
    if (!parsed || !hash || !Number(time)) continue
    entries.push({ hash, time: Number(time), date, ...parsed })
  }
  return entries
}

/** 某个时间之后的改动（上次打开的版本之后新增的） */
export function entriesSince(entries: readonly ChangelogEntry[], since: number): ChangelogEntry[] {
  return entries.filter((entry) => entry.time > since)
}

/** 按日期分组，保持新的在前 */
export function groupByDate(entries: readonly ChangelogEntry[]): Array<{ date: string; entries: ChangelogEntry[] }> {
  const groups: Array<{ date: string; entries: ChangelogEntry[] }> = []
  for (const entry of entries) {
    const last = groups.at(-1)
    if (last?.date === entry.date) last.entries.push(entry)
    else groups.push({ date: entry.date, entries: [entry] })
  }
  return groups
}

/** 比较 `v1.2.3` 形式的版本号：a 比 b 新返回正数；带预发布后缀的只比数字部分 */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split(/[-+]/)[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0)
  const pa = parts(a)
  const pb = parts(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}
