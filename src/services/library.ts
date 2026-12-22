/**
 * 卡库管理：回收站、置顶、最近打开、版本分组、标签管理、批量修改。
 * 这些都是本地字段（除了作者），不写进卡片。
 */
import { syncLegacyMirror } from '@/core/card/mirror'
import { uuid } from '@/core/util/id'
import { db, type CardRecord } from '@/db/db'
import { deleteCards } from './cards'
import { saveSnapshot } from './snapshots'

/** 回收站保留天数，过期自动彻底删除 */
export const TRASH_KEEP_DAYS = 30

export const isTrashed = (r: Pick<CardRecord, 'deletedAt'>) => r.deletedAt != null

/** 放进回收站：卡库里不再显示，版本、原件、助手对话都还在，可以还原 */
export async function trashCards(ids: string[]): Promise<void> {
  const now = Date.now()
  await db.cards.where('id').anyOf(ids).modify({ deletedAt: now })
}

export async function restoreCards(ids: string[]): Promise<void> {
  await db.cards
    .where('id')
    .anyOf(ids)
    .modify((r) => {
      delete r.deletedAt
    })
}

/** 彻底删除回收站里超过保留天数的卡，返回删除的张数 */
export async function purgeExpiredTrash(now = Date.now()): Promise<number> {
  const cutoff = now - TRASH_KEEP_DAYS * 24 * 3600 * 1000
  const ids = (await db.cards.toArray()).filter((r) => r.deletedAt != null && r.deletedAt < cutoff).map((r) => r.id)
  if (ids.length > 0) await deleteCards(ids)
  return ids.length
}

export async function setPinned(ids: string[], pinned: boolean): Promise<void> {
  await db.cards
    .where('id')
    .anyOf(ids)
    .modify((r) => {
      if (pinned) r.pinned = true
      else delete r.pinned
    })
}

/** 记录打开时间（不算修改，不动 updatedAt） */
export async function markOpened(id: string): Promise<void> {
  await db.cards.update(id, { openedAt: Date.now() })
}

/** 把几张卡归到同一组：沿用目标卡所在的组 */
export async function joinFamily(ids: string[], familyKey: string): Promise<void> {
  await db.cards.where('id').anyOf(ids).modify({ family: familyKey })
}

/** 让这些卡单独成组（不再按名字自动归组） */
export async function leaveFamily(ids: string[]): Promise<void> {
  await db.cards
    .where('id')
    .anyOf(ids)
    .modify((r) => {
      r.family = `solo:${uuid()}`
    })
}

/** 恢复按名字自动归组 */
export async function resetFamily(ids: string[]): Promise<void> {
  await db.cards
    .where('id')
    .anyOf(ids)
    .modify((r) => {
      delete r.family
    })
}

/**
 * 标签改名；改成已有的标签就相当于合并。返回涉及的卡数。
 * 不动 updatedAt：标签是卡库里的整理信息，不算改卡。
 */
export async function renameTag(from: string, to: string): Promise<number> {
  const target = to.trim()
  if (!target || target === from) return 0
  return db.cards
    .filter((r) => r.localTags.includes(from))
    .modify((r) => {
      const next = r.localTags.map((t) => (t === from ? target : t))
      r.localTags = [...new Set(next)]
    })
}

export async function deleteTag(tag: string): Promise<number> {
  return db.cards
    .filter((r) => r.localTags.includes(tag))
    .modify((r) => {
      r.localTags = r.localTags.filter((t) => t !== tag)
    })
}

export interface BatchMetaPatch {
  /** 写进卡片的作者（creator 字段） */
  creator?: string
  /** 来源备注：replace 覆盖，append 追加一行 */
  note?: { text: string; mode: 'replace' | 'append' }
  sourceUrl?: string
}

/** 批量改作者、来源备注、来源链接；改作者会先存一个自动版本 */
export async function batchUpdateMeta(ids: string[], patch: BatchMetaPatch): Promise<void> {
  const records = (await db.cards.bulkGet(ids)).filter((r): r is CardRecord => !!r)
  for (const record of records) {
    const changes: Partial<CardRecord> = {}
    if (patch.creator !== undefined && patch.creator !== record.card.data.creator) {
      await saveSnapshot(record.id, record.card, 'auto', '批量改作者之前')
      const card = structuredClone(record.card)
      card.data.creator = patch.creator
      syncLegacyMirror(card)
      changes.card = card
      changes.rev = uuid()
      changes.updatedAt = Date.now()
    }
    if (patch.note) {
      const text = patch.note.text.trim()
      changes.note = patch.note.mode === 'replace' ? text : [record.note, text].filter(Boolean).join('\n')
    }
    if (patch.sourceUrl !== undefined) changes.sourceUrl = patch.sourceUrl.trim()
    if (Object.keys(changes).length > 0) await db.cards.update(record.id, changes)
  }
}
