/**
 * 整库备份与恢复：zip 包，manifest.json 存卡片、世界书、卡的原件、版本快照和助手对话，头像单独存成 PNG。
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { jsonEqual } from '@/core/mvu/diff'
import { uuid } from '@/core/util/id'
import { db, type AssistantChatRecord, type CardOriginalRecord, type CardRecord, type CardSnapshotRecord, type LorebookRecord } from '@/db/db'
import { blobToBytes, bytesToBlob } from '@/lib/image'
import { avatarFromPng } from './cards'
import { snapshotBeforeReplace } from './snapshots'

const APP_ID = 'role-card-editor'
// 2：加入卡的原件（originals）；3：加入助手对话；4：加入版本快照；5：版本快照可以带头像；恢复时兼容旧版本
const BACKUP_VERSION = 5

interface BackupManifest {
  app: string
  version: number
  exportedAt: string
  cards: Array<Omit<CardRecord, 'avatar'> & { avatarFile: string | null }>
  lorebooks: LorebookRecord[]
  originals?: Array<Omit<CardOriginalRecord, 'avatar'> & { avatarFile: string | null }>
  assistantChats?: AssistantChatRecord[]
  /** avatarFile 没有这一项表示这个版本没存头像，null 表示当时没有头像 */
  snapshots?: Array<Omit<CardSnapshotRecord, 'avatar'> & { avatarFile?: string | null }>
}

export async function exportBackup(): Promise<{ bytes: Uint8Array; cards: number; lorebooks: number }> {
  const cards = await db.cards.toArray()
  const lorebooks = await db.lorebooks.toArray()
  const originals = await db.originals.toArray()
  const assistantChats = await db.assistantChats.toArray()
  const snapshots = await db.snapshots.toArray()
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {}

  const manifestCards: BackupManifest['cards'] = []
  for (const { avatar, ...rest } of cards) {
    let avatarFile: string | null = null
    if (avatar) {
      avatarFile = `avatars/${rest.id}.png`
      files[avatarFile] = [await blobToBytes(avatar), { level: 0 }]
    }
    manifestCards.push({ ...rest, avatarFile })
  }

  const manifestOriginals: NonNullable<BackupManifest['originals']> = []
  for (const { avatar, ...rest } of originals) {
    let avatarFile: string | null = null
    if (rest.avatarSaved && avatar) {
      avatarFile = `originals/${rest.cardId}.png`
      files[avatarFile] = [await blobToBytes(avatar), { level: 0 }]
    }
    manifestOriginals.push({ ...rest, avatarFile })
  }

  const manifestSnapshots: NonNullable<BackupManifest['snapshots']> = []
  for (const { avatar, ...rest } of snapshots) {
    if (avatar === undefined) {
      manifestSnapshots.push(rest)
      continue
    }
    const avatarFile = avatar ? `snapshots/${rest.id}.png` : null
    if (avatar && avatarFile) files[avatarFile] = [await blobToBytes(avatar), { level: 0 }]
    manifestSnapshots.push({ ...rest, avatarFile })
  }

  const manifest: BackupManifest = {
    app: APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    cards: manifestCards,
    lorebooks,
    originals: manifestOriginals,
    assistantChats,
    snapshots: manifestSnapshots,
  }
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  return { bytes: zipSync(files), cards: cards.length, lorebooks: lorebooks.length }
}

export type RestoreMode = 'merge' | 'replace'

export interface RestoreResult {
  cards: number
  lorebooks: number
  /** 合并时和备份不同、先把原来的内容存成版本的卡数 */
  keptCards: number
  /** 合并时和备份不同、先把原来的内容另存成一本的世界书数 */
  keptLorebooks: number
}

/**
 * 恢复备份。
 * - merge：同一张卡、同一本世界书换成备份里的，其余保留。原来的内容和备份不同时先留一份：卡存成自动版本，世界书另存一本。
 * - replace：先清空再恢复。
 */
export async function restoreBackup(bytes: Uint8Array, mode: RestoreMode): Promise<RestoreResult> {
  const files = unzipSync(bytes)
  const manifestFile = files['manifest.json']
  if (!manifestFile) throw new Error('不是本应用的备份文件（缺少 manifest.json）')
  const manifest = JSON.parse(strFromU8(manifestFile)) as BackupManifest
  if (manifest.app !== APP_ID) throw new Error('不是本应用的备份文件')

  const cards: CardRecord[] = manifest.cards.map(({ avatarFile, ...rest }) => ({
    ...rest,
    // 换一个内容版本号，正开着这张卡的标签页才知道内容变了
    rev: uuid(),
    // 旧备份里的头像可能还带着卡片文本，恢复时顺手去掉
    avatar: avatarFile && files[avatarFile] ? avatarFromPng(files[avatarFile]) : null,
  }))

  const originals: CardOriginalRecord[] = (manifest.originals ?? []).map(({ avatarFile, ...rest }) => ({
    ...rest,
    avatar: avatarFile && files[avatarFile] ? bytesToBlob(files[avatarFile]) : null,
  }))

  const lorebooks: LorebookRecord[] = manifest.lorebooks.map((r) => ({ ...r, rev: uuid() }))

  const snapshots: CardSnapshotRecord[] = (manifest.snapshots ?? []).map(({ avatarFile, ...rest }) => {
    if (avatarFile === undefined) return rest
    return { ...rest, avatar: avatarFile && files[avatarFile] ? bytesToBlob(files[avatarFile]) : null }
  })

  let assistantChats = manifest.assistantChats ?? []
  let keptCards = 0
  let keptLorebooks = 0

  await db.transaction('rw', [db.cards, db.lorebooks, db.originals, db.assistantChats, db.snapshots], async () => {
    if (mode === 'replace') {
      await db.cards.clear()
      await db.lorebooks.clear()
      await db.originals.clear()
      await db.assistantChats.clear()
      await db.snapshots.clear()
    } else {
      const originalCards = new Map(originals.map((o) => [o.cardId, o.card]))
      for (const next of cards) {
        const current = await db.cards.get(next.id)
        if (!current) continue
        const original = originalCards.get(next.id) ?? null
        if (await snapshotBeforeReplace(current, { card: next.card, avatar: next.avatar, original }, '恢复备份之前')) keptCards++
      }
      for (const next of lorebooks) {
        const current = await db.lorebooks.get(next.id)
        if (!current || (current.note === next.note && jsonEqual(current.book, next.book))) continue
        const name = `${current.name}（恢复备份之前）`
        await db.lorebooks.add({ ...current, id: uuid(), name, book: { ...current.book, name } })
        keptLorebooks++
      }
      // 助手对话只会越聊越多，保留较新的一份
      const localChats = await db.assistantChats.bulkGet(assistantChats.map((c) => c.cardId))
      assistantChats = assistantChats.filter((c, i) => (localChats[i]?.updatedAt ?? 0) <= c.updatedAt)
    }
    await db.cards.bulkPut(cards)
    await db.lorebooks.bulkPut(lorebooks)
    await db.originals.bulkPut(originals)
    if (assistantChats.length) {
      await db.assistantChats.bulkPut(assistantChats)
    }
    if (snapshots.length) {
      await db.snapshots.bulkPut(snapshots)
    }
  })
  return { cards: cards.length, lorebooks: lorebooks.length, keptCards, keptLorebooks }
}

/** 申请持久化存储，降低浏览器清理数据的风险 */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function storageStatus(): Promise<{ persisted: boolean | null; usage: number | null; quota: number | null }> {
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null
  const estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null
  return { persisted, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null }
}
