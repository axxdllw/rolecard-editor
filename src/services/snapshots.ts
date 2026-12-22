/**
 * 卡的版本快照：手动“存一个版本”，或者整卡还原、AI 全部应用、批量替换、覆盖导入、恢复备份之前自动存一份。
 * 一般只存卡片数据；头像也要被换掉时才连头像一起存。自动版本每张卡只留最近 AUTO_KEEP 个。
 */
import type { CharacterCardV3 } from '@/core/card/types'
import { jsonEqual } from '@/core/mvu/diff'
import { uuid } from '@/core/util/id'
import { db, type CardRecord, type CardSnapshotRecord } from '@/db/db'
import { sameBlob } from '@/lib/image'

export const AUTO_KEEP = 20

export function countSnapshots(cardId: string): Promise<number> {
  return db.snapshots.where('cardId').equals(cardId).count()
}

/** 一张卡的所有版本，新的在前 */
export async function listSnapshots(cardId: string): Promise<CardSnapshotRecord[]> {
  const list = await db.snapshots.where('cardId').equals(cardId).toArray()
  return list.sort((a, b) => b.createdAt - a.createdAt)
}

/**
 * 存一个版本。自动版本和最近一个版本内容相同时不重复存，返回 null。
 * 存完自动版本后，超出 AUTO_KEEP 的旧自动版本会被删掉。
 * avatar 只在头像也要被换掉时传（null 表示当时没有头像）。
 */
export async function saveSnapshot(
  cardId: string,
  card: CharacterCardV3,
  kind: CardSnapshotRecord['kind'],
  label = '',
  avatar?: Blob | null,
): Promise<CardSnapshotRecord | null> {
  return db.transaction('rw', db.snapshots, async () => {
    const list = await listSnapshots(cardId)
    const avatarKept = avatar === undefined || (list[0]?.avatar !== undefined && sameBlob(list[0].avatar, avatar))
    if (kind === 'auto' && list[0] && avatarKept && jsonEqual(list[0].card, card)) return null
    const record: CardSnapshotRecord = {
      id: uuid(),
      cardId,
      card: structuredClone(card),
      kind,
      label: label.trim(),
      ...(avatar === undefined ? {} : { avatar }),
      createdAt: Date.now(),
    }
    await db.snapshots.add(record)
    if (kind === 'auto') {
      const stale = list.filter((s) => s.kind === 'auto').slice(AUTO_KEEP - 1)
      if (stale.length > 0) await db.snapshots.bulkDelete(stale.map((s) => s.id))
    }
    return record
  })
}

/**
 * 整张卡要被外来的内容换掉（覆盖导入、恢复备份）之前，把现在的内容存成自动版本，返回有没有存。
 * 原件也会跟着换掉，所以原件和现在的内容、换上来的原件都不同时，也另存一份。
 * 要在换掉之前、同一个事务里调用（事务要包含 originals 和 snapshots）。
 */
export async function snapshotBeforeReplace(
  record: Pick<CardRecord, 'id' | 'card' | 'avatar'>,
  next: {
    card: CharacterCardV3
    avatar: Blob | null
    /** 换上来的原件；null 表示原件不变 */
    original: CharacterCardV3 | null
  },
  reason: string,
): Promise<boolean> {
  let saved = false
  const original = await db.originals.get(record.id)
  if (original && next.original && !jsonEqual(original.card, next.original) && !jsonEqual(original.card, record.card)) {
    await saveSnapshot(record.id, original.card, 'auto', `${reason}的原件`, original.avatarSaved ? original.avatar : undefined)
    saved = true
  }
  const avatarChanged = !sameBlob(record.avatar, next.avatar)
  if (avatarChanged || !jsonEqual(record.card, next.card)) {
    await saveSnapshot(record.id, record.card, 'auto', reason, avatarChanged ? record.avatar : undefined)
    saved = true
  }
  return saved
}

export async function renameSnapshot(id: string, label: string): Promise<void> {
  await db.snapshots.update(id, { label: label.trim() })
}

export async function deleteSnapshot(id: string): Promise<void> {
  await db.snapshots.delete(id)
}

/** 删掉一张卡的全部自动版本（手动版本保留） */
export async function deleteAutoSnapshots(cardId: string): Promise<void> {
  await db.snapshots
    .where('cardId')
    .equals(cardId)
    .filter((s) => s.kind === 'auto')
    .delete()
}

/** 删卡时一起删掉它的所有版本 */
export async function deleteSnapshotsOfCards(cardIds: string[]): Promise<void> {
  await db.snapshots.where('cardId').anyOf(cardIds).delete()
}
