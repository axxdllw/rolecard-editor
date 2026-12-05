/**
 * 卡库整理：多条件筛选、排序（置顶优先）、按角色把多个版本归成一组、导入时找内容相似的卡。
 * 只依赖卡片数据和几个本地字段，不碰数据库。
 */
import type { CharacterCardV3 } from '../card/types'
import { getRegexScripts } from '../regex/regex'
import { countScripts } from '../tavern-helper/scripts'

/** 筛选排序要用到的卡库记录字段（和数据库里的 CardRecord 对应） */
export interface OrganizableCard {
  id: string
  card: CharacterCardV3
  name: string
  localTags: string[]
  sourceFormat: string
  stats: {
    entries: number
    regex: number
    greetings: number
    constantTokens: number | null
  }
  createdAt: number
  updatedAt: number
  pinned?: boolean
  openedAt?: number
  /** 手动指定的分组；没有时按名字自动归组 */
  family?: string
}

export type CardFeature = 'lorebook' | 'regex' | 'scripts' | 'altGreetings'

export const CARD_FEATURE_LABELS: Record<CardFeature, string> = {
  lorebook: '有世界书',
  regex: '有正则',
  scripts: '有酒馆助手脚本',
  altGreetings: '有备选开场白',
}

export type TokenRange = 'lt1k' | '1k-3k' | '3k-8k' | 'gt8k'

export const TOKEN_RANGE_LABELS: Record<TokenRange, string> = {
  lt1k: '1k 以下',
  '1k-3k': '1k～3k',
  '3k-8k': '3k～8k',
  gt8k: '8k 以上',
}

const TOKEN_BOUNDS: Record<TokenRange, [number, number]> = {
  lt1k: [0, 1000],
  '1k-3k': [1000, 3000],
  '3k-8k': [3000, 8000],
  gt8k: [8000, Infinity],
}

export interface LibraryFilter {
  tags: string[]
  /** all：同时有这些标签；any：有其中任一个 */
  tagMode: 'all' | 'any'
  features: CardFeature[]
  tokenRanges: TokenRange[]
  formats: string[]
  pinnedOnly: boolean
}

export const EMPTY_FILTER: LibraryFilter = {
  tags: [],
  tagMode: 'all',
  features: [],
  tokenRanges: [],
  formats: [],
  pinnedOnly: false,
}

export function activeFilterCount(f: LibraryFilter): number {
  return f.tags.length + f.features.length + f.tokenRanges.length + f.formats.length + (f.pinnedOnly ? 1 : 0)
}

export function hasFeature(record: OrganizableCard, feature: CardFeature): boolean {
  switch (feature) {
    case 'lorebook':
      return record.stats.entries > 0
    case 'regex':
      return record.stats.regex > 0 || getRegexScripts(record.card.data.extensions ?? {}).length > 0
    case 'scripts':
      return countScripts(record.card.data.extensions ?? {}) > 0
    case 'altGreetings':
      return (record.card.data.alternate_greetings?.length ?? 0) > 0
  }
}

export function matchesFilter(record: OrganizableCard, f: LibraryFilter): boolean {
  if (f.pinnedOnly && !record.pinned) return false
  if (f.tags.length > 0) {
    const has = (t: string) => record.localTags.includes(t)
    if (f.tagMode === 'all' ? !f.tags.every(has) : !f.tags.some(has)) return false
  }
  if (!f.features.every((feature) => hasFeature(record, feature))) return false
  if (f.tokenRanges.length > 0) {
    const tokens = record.stats.constantTokens
    if (tokens == null) return false
    if (!f.tokenRanges.some((r) => tokens >= TOKEN_BOUNDS[r][0] && tokens < TOKEN_BOUNDS[r][1])) return false
  }
  if (f.formats.length > 0 && !f.formats.includes(record.sourceFormat)) return false
  return true
}

export const SOURCE_FORMAT_LABELS: Record<string, string> = {
  png: 'PNG',
  json: 'JSON',
  charx: 'CharX',
  new: '自己新建',
  copy: '副本',
}

export type LibrarySortKey = 'updatedAt' | 'createdAt' | 'openedAt' | 'name' | 'tokens' | 'entries'

export const SORT_KEY_LABELS: Record<LibrarySortKey, string> = {
  updatedAt: '最近修改',
  createdAt: '最近导入',
  openedAt: '最近打开',
  name: '按名字',
  tokens: '常驻 token 多',
  entries: '世界书条目多',
}

export function compareForSort(a: OrganizableCard, b: OrganizableCard, key: LibrarySortKey): number {
  switch (key) {
    case 'name':
      return a.name.localeCompare(b.name, 'zh')
    case 'openedAt':
      return (b.openedAt ?? 0) - (a.openedAt ?? 0) || b.updatedAt - a.updatedAt
    case 'tokens':
      return (b.stats.constantTokens ?? -1) - (a.stats.constantTokens ?? -1)
    case 'entries':
      return b.stats.entries - a.stats.entries
    default:
      return b[key] - a[key]
  }
}

/** 排序：置顶的在前，其余按所选方式 */
export function sortCards<T extends OrganizableCard>(list: T[], key: LibrarySortKey): T[] {
  return [...list].sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true) || compareForSort(a, b, key))
}

const VERSION_TAIL =
  /[\s_\-—·]*(?:[(（[【［「『<《][^)）\]】］」』>》]*[)）\]】］」』>》]|v(?:er)?\.?\s*\d+(?:\.\d+)*|版本?\s*\d+|副本|copy|\d+(?:\.\d+)*)\s*$/i

/**
 * 归组用的名字：去掉末尾的版本号、括号说明、“副本”等，忽略大小写和空格。
 * 例如“弗洛洛 v2”“弗洛洛（完整版）”“弗洛洛 副本”都归到“弗洛洛”。
 */
export function familyName(name: string): string {
  let s = name.trim()
  for (let i = 0; i < 5; i++) {
    const next = s.replace(VERSION_TAIL, '').trim()
    if (next === s || next === '') break
    s = next
  }
  return s.toLowerCase().replace(/[\s_\-—·・.]+/g, '')
}

export function familyKey(record: Pick<OrganizableCard, 'name' | 'family'>): string {
  return record.family || `name:${familyName(record.name)}`
}

export interface CardFamily<T> {
  key: string
  /** 组里的卡，按当前排序方式排好；第一张是代表 */
  cards: T[]
}

/** 把排好序的卡按角色归组，组的顺序跟随每组第一张卡 */
export function groupFamilies<T extends OrganizableCard>(sorted: T[]): CardFamily<T>[] {
  const map = new Map<string, CardFamily<T>>()
  for (const card of sorted) {
    const key = familyKey(card)
    const family = map.get(key)
    if (family) family.cards.push(card)
    else map.set(key, { key, cards: [card] })
  }
  return [...map.values()]
}

/** 相似度用的文本：描述 + 主开场白 + 性格 */
export function fingerprintText(card: CharacterCardV3): string {
  const d = card.data
  return [d.description, d.first_mes, d.personality].filter((t) => typeof t === 'string').join('\n')
}

/** 文本的字符二元组集合（去掉空白），用来算相似度 */
export function bigrams(text: string, limit = 20000): Set<string> {
  const chars = [...text.replace(/\s+/g, '').slice(0, limit)]
  const set = new Set<string>()
  for (let i = 0; i < chars.length - 1; i++) set.add(chars[i] + chars[i + 1])
  return set
}

/** Jaccard 相似度，0～1 */
export function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  const [small, large] = a.size < b.size ? [a, b] : [b, a]
  let inter = 0
  for (const x of small) if (large.has(x)) inter++
  return inter / (a.size + b.size - inter)
}

export const SIMILAR_THRESHOLD = 0.6

/** 找出和这张卡内容最像的卡（相似度达到阈值才算） */
export function findSimilarCard<T extends OrganizableCard>(
  card: CharacterCardV3,
  candidates: T[],
  cache = new Map<string, Set<string>>(),
): { record: T; score: number } | null {
  const target = bigrams(fingerprintText(card))
  if (target.size < 20) return null
  let best: { record: T; score: number } | null = null
  for (const record of candidates) {
    let grams = cache.get(record.id)
    if (!grams) {
      grams = bigrams(fingerprintText(record.card))
      cache.set(record.id, grams)
    }
    const score = similarity(target, grams)
    if (score >= SIMILAR_THRESHOLD && (!best || score > best.score)) best = { record, score }
  }
  return best
}
