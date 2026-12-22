/**
 * 卡库服务：导入、新建、复制、保存、导出、删除。
 */
import { zipSync } from 'fflate'
import { applyDraftToCard, type DraftCard, type DraftFieldKey } from '@/core/ai/tasks/draftCard'
import { parseCharx } from '@/core/card/charx'
import { createEmptyCard, type DescriptionTemplate } from '@/core/card/create'
import { CardParseError, parseCardJson, parseCardPng, serializeCardJson, stripCardPng, writeCardPng, type ParsedCard } from '@/core/card/io'
import { syncLegacyMirror } from '@/core/card/mirror'
import type { CharacterCardV3 } from '@/core/card/types'
import { constantPromptTexts } from '@/core/lorebook/assemble'
import { getRegexScripts } from '@/core/regex/regex'
import { uuid } from '@/core/util/id'
import { db, type CardRecord, type CardStats } from '@/db/db'
import { fileKind, safeFileName } from '@/lib/files'
import { blobToBytes, bytesToBlob, defaultAvatarPng, toPngBlob } from '@/lib/image'
import { countTokens } from '@/lib/tokens'
import { deleteAssistantChats } from './assistantChats'
import { exportLorebookJson } from './lorebooks'
import { copyOriginal, deleteOriginals, saveImportOriginal } from './originals'
import { deleteSnapshotsOfCards, snapshotBeforeReplace } from './snapshots'

export function computeStats(card: CharacterCardV3): CardStats {
  const joined = constantPromptTexts(card).join('\n')
  const entries = card.data.character_book?.entries ?? []
  return {
    entries: entries.length,
    enabledEntries: entries.filter((e) => e.enabled !== false).length,
    greetings: (card.data.first_mes ? 1 : 0) + (card.data.alternate_greetings?.length ?? 0),
    regex: getRegexScripts(card.data.extensions ?? {}).length,
    constantChars: joined.length,
    constantTokens: countTokens(joined),
  }
}

export interface ImportedCard {
  parsed: ParsedCard
  avatar: Blob | null
  fileName: string
  sourceFormat: CardRecord['sourceFormat']
}

/** 头像只存图像：去掉 PNG 里的旧卡片文本，免得和卡片 JSON 重复存一份 */
export function avatarFromPng(bytes: Uint8Array): Blob {
  try {
    return bytesToBlob(stripCardPng(bytes))
  } catch {
    return bytesToBlob(bytes)
  }
}

const AVATAR_COMPACTED_KEY = 'rce-avatar-compacted'
let compacting: Promise<number> | null = null

/**
 * 一次性清理：早期导入的卡把整个原 PNG 存成头像，里面带着旧的卡片文本。
 * 逐张去掉这些文本，返回省下的字节数；跑完一遍后不再执行。
 */
export function compactStoredAvatars(): Promise<number> {
  compacting ??= runCompactAvatars()
  return compacting
}

async function runCompactAvatars(): Promise<number> {
  if (localStorage.getItem(AVATAR_COMPACTED_KEY)) return 0
  let saved = 0
  for (const id of await db.cards.toCollection().primaryKeys()) {
    const avatar = (await db.cards.get(id))?.avatar
    if (!avatar) continue
    const compact = avatarFromPng(await blobToBytes(avatar))
    if (compact.size >= avatar.size) continue
    // 期间头像被换掉的话就不动它
    await db.cards
      .where('id')
      .equals(id)
      .modify((r) => {
        if (r.avatar?.size === avatar.size) r.avatar = compact
      })
    saved += avatar.size - compact.size
  }
  localStorage.setItem(AVATAR_COMPACTED_KEY, String(Date.now()))
  return saved
}

/** 读取一个角色卡文件（PNG / JSON / CharX），不写数据库 */
export async function readCardFile(file: File): Promise<ImportedCard> {
  const kind = fileKind(file)
  if (kind === 'png') {
    const bytes = new Uint8Array(await file.arrayBuffer())
    return { parsed: parseCardPng(bytes), avatar: avatarFromPng(bytes), fileName: file.name, sourceFormat: 'png' }
  }
  if (kind === 'json') {
    return { parsed: parseCardJson(await file.text()), avatar: null, fileName: file.name, sourceFormat: 'json' }
  }
  if (kind === 'charx') {
    const parsed = parseCharx(new Uint8Array(await file.arrayBuffer()))
    let avatar: Blob | null = null
    if (parsed.avatar) {
      try {
        const png = await toPngBlob(new Blob([parsed.avatar.bytes.slice()], { type: `image/${parsed.avatar.ext}` }))
        avatar = avatarFromPng(await blobToBytes(png))
      } catch {
        parsed.warnings.push('CharX 里的头像无法读取，导出时会使用默认头像')
      }
    }
    return { parsed, avatar, fileName: file.name, sourceFormat: 'charx' }
  }
  throw new CardParseError('不支持的文件类型，请选择 PNG、JSON 或 CharX')
}

function newRecord(card: CharacterCardV3, avatar: Blob | null, meta: Partial<CardRecord>): CardRecord {
  const now = Date.now()
  return {
    id: uuid(),
    card,
    avatar,
    name: card.data.name,
    localTags: [],
    note: '',
    sourceUrl: '',
    sourceFormat: 'new',
    fileName: '',
    stats: computeStats(card),
    createdAt: now,
    updatedAt: now,
    ...meta,
  }
}

export async function findCardsByName(name: string): Promise<CardRecord[]> {
  return db.cards
    .where('name')
    .equals(name)
    .filter((r) => r.deletedAt == null)
    .toArray()
}

/**
 * 保存导入的卡；replaceId 有值时覆盖那张卡（保留它的本地标签和备注，原来的内容先存成自动版本）。
 * 同时把导入的版本存为原件。
 */
export async function addImportedCard(imported: ImportedCard, replaceId?: string): Promise<string> {
  const { parsed, avatar, fileName, sourceFormat } = imported
  return db.transaction('rw', db.cards, db.originals, db.snapshots, async () => {
    if (replaceId) {
      const existing = await db.cards.get(replaceId)
      if (existing) {
        const nextAvatar = avatar ?? existing.avatar
        await snapshotBeforeReplace(existing, { card: parsed.card, avatar: nextAvatar, original: parsed.card }, '覆盖导入之前')
        await db.cards.put({
          ...existing,
          card: parsed.card,
          rev: uuid(),
          avatar: nextAvatar,
          name: parsed.card.data.name,
          sourceFormat,
          fileName,
          stats: computeStats(parsed.card),
          updatedAt: Date.now(),
        })
        await saveImportOriginal(replaceId, parsed.card, fileName)
        return replaceId
      }
    }
    const record = newRecord(parsed.card, avatar, { sourceFormat, fileName })
    await db.cards.add(record)
    await saveImportOriginal(record.id, parsed.card, fileName)
    return record.id
  })
}

export async function createCard(
  name: string,
  templateId: DescriptionTemplate['id'],
  avatar: Blob | null,
  descriptionOverride?: string,
): Promise<string> {
  const record = newRecord(createEmptyCard(name, templateId, descriptionOverride), avatar, { sourceFormat: 'new' })
  await db.cards.add(record)
  return record.id
}

/** 用 AI 生成的草稿新建一张卡：先按描述写法（或快速设定生成的描述）建空卡，再写入勾选的草稿项 */
export async function createCardFromDraft(
  name: string,
  templateId: DescriptionTemplate['id'],
  avatar: Blob | null,
  draft: DraftCard,
  fields: ReadonlySet<DraftFieldKey>,
  descriptionOverride?: string,
): Promise<string> {
  const card = createEmptyCard(name, templateId, descriptionOverride)
  applyDraftToCard(card, draft, fields)
  syncLegacyMirror(card)
  const record = newRecord(card, avatar, { sourceFormat: 'new' })
  await db.cards.add(record)
  return record.id
}

/** 复制一张卡：卡片数据完全相同，用于修改前留原版 */
export async function duplicateCard(id: string): Promise<string | null> {
  const source = await db.cards.get(id)
  if (!source) return null
  const record = newRecord(structuredClone(source.card), source.avatar, {
    sourceFormat: 'copy',
    fileName: source.fileName,
    localTags: [...source.localTags],
    note: `复制自「${source.name}」${source.note ? `；${source.note}` : ''}`,
    sourceUrl: source.sourceUrl,
  })
  await db.transaction('rw', db.cards, db.originals, async () => {
    await db.cards.add(record)
    await copyOriginal(id, record.id)
  })
  return record.id
}

/** saved：已写入；conflict：库里的内容在别处被改过，没有写入；missing：已经被删除 */
export type SaveResult = 'saved' | 'conflict' | 'missing'

/**
 * 保存编辑器里的卡。baseRev 是编辑器载入（或上次保存）时的内容版本号，和库里的对不上，
 * 说明别的标签页、覆盖导入或恢复备份改过这张卡，这时不写入，免得把那边的改动整张盖掉。
 */
export async function saveCard(id: string, card: CharacterCardV3, baseRev: string | undefined, nextRev: string): Promise<SaveResult> {
  const stats = computeStats(card)
  return db.transaction('rw', db.cards, async () => {
    const current = await db.cards.get(id)
    if (!current) return 'missing'
    if (current.rev !== baseRev) return 'conflict'
    await db.cards.put({ ...current, card, rev: nextRev, name: card.data.name, stats, updatedAt: Date.now() })
    return 'saved'
  })
}

export async function updateCardMeta(id: string, meta: Partial<Pick<CardRecord, 'localTags' | 'note' | 'sourceUrl'>>) {
  await db.cards.update(id, { ...meta, updatedAt: Date.now() })
}

export async function deleteCards(ids: string[]) {
  await db.transaction('rw', [db.cards, db.originals, db.assistantChats, db.snapshots], async () => {
    await db.cards.bulkDelete(ids)
    await deleteOriginals(ids)
    await deleteAssistantChats(ids)
    await deleteSnapshotsOfCards(ids)
  })
}

export function cardFileBase(record: Pick<CardRecord, 'card'>): string {
  return safeFileName(record.card.data.name, '角色卡')
}

export async function exportCardPng(record: Pick<CardRecord, 'card' | 'avatar'>): Promise<Uint8Array<ArrayBuffer>> {
  const avatar = record.avatar ? await toPngBlob(record.avatar) : await defaultAvatarPng(record.card.data.name)
  return writeCardPng(await blobToBytes(avatar), record.card)
}

export function exportCardJson(record: Pick<CardRecord, 'card'>): string {
  return serializeCardJson(record.card)
}

/** 卡内世界书单独导出为 ST 世界书 JSON（ST 世界书面板只认这种格式）；卡里没有条目时返回 null */
export function exportCardLorebook(record: Pick<CardRecord, 'card'>): { json: string; fileName: string } | null {
  const book = record.card.data.character_book
  if (!book?.entries.length) return null
  const base = safeFileName(book.name ?? '', '') || `${cardFileBase(record)}-世界书`
  return { json: exportLorebookJson(book), fileName: `${base}.json` }
}

/** 批量导出为 zip，每张卡一个 PNG，重名时自动加序号 */
export async function exportCardsZip(records: CardRecord[]): Promise<Uint8Array> {
  const files: Record<string, [Uint8Array, { level: 0 }]> = {}
  for (const record of records) {
    const base = cardFileBase(record)
    let name = `${base}.png`
    for (let i = 2; files[name]; i++) name = `${base} (${i}).png`
    files[name] = [await exportCardPng(record), { level: 0 }]
  }
  return zipSync(files)
}
