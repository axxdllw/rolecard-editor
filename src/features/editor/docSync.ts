/**
 * 编辑中的文档和本地库保持一致。同一份内容可能在别处被改掉：另一个标签页、覆盖导入、恢复备份。
 *
 * - 这里没有未保存的改动：直接载入新内容。
 * - 这里也有改动：不写入，先把这里的内容另存一份，再由用户选用哪一份；没选上的那份都找得回来。
 */
import { uuid } from '@/core/util/id'
import type { DocStore } from './docStore'

export interface DocSource<T, R extends { rev?: string }> {
  read: () => Promise<R | undefined>
  toDoc: (record: R, current: T | null) => T
  /** 库里的内容版本号还是 baseRev 时写入，并换成 nextRev；对不上时不写，返回 conflict；已经被删除时返回 missing */
  write: (doc: T, baseRev: string | undefined, nextRev: string) => Promise<'saved' | 'conflict' | 'missing'>
  /** 冲突时把其中一份另存起来（here：这个页面里的；other：别处保存的），返回撤回这次另存的函数 */
  stash: (doc: T, side: ConflictSide) => Promise<() => Promise<void>>
  /** 载入了别处保存的内容 */
  onLoaded?: (record: R) => void
}

export type ConflictSide = 'here' | 'other'

export class DocConflictError extends Error {
  constructor() {
    super('这份内容在别处也被改过，等待选择用哪一份')
    this.name = 'DocConflictError'
  }
}

export interface DocSyncOptions<T, R extends { rev?: string }> {
  store: DocStore<T>
  source: DocSource<T, R>
  /** 载入文档时的内容版本号 */
  rev: string | undefined
  onConflict: () => void
  /** 载入了别处的新内容 */
  onReloaded: () => void
  /** 页面已经关掉才发现冲突，没法再问用户；这里的内容已经另存 */
  onLost: () => void
}

export interface DocSync<T> {
  save: (doc: T) => Promise<void>
  /** 库里的内容版本号变了时调用 */
  checkExternal: (rev: string | undefined, isDirty: () => boolean) => Promise<void>
  /** 选用哪一份；选 here 之后要再保存一次 */
  resolve: (side: ConflictSide) => Promise<void>
  setActive: (active: boolean) => void
}

export function createDocSync<T extends object, R extends { rev?: string }>(options: DocSyncOptions<T, R>): DocSync<T> {
  const { store, source } = options
  let baseRev = options.rev
  let active = true
  let writing = false
  let conflicted = false
  /** 冲突时已经把这里的内容另存；值是撤回它的函数 */
  let undoStash: (() => Promise<void>) | null = null

  const load = (record: R) => {
    store.getState().load(source.toDoc(record, store.getState().doc))
    baseRev = record.rev
    source.onLoaded?.(record)
  }

  return {
    save: async (doc) => {
      if (conflicted) throw new DocConflictError()
      const nextRev = uuid()
      writing = true
      try {
        const result = await source.write(doc, baseRev, nextRev)
        if (result === 'saved') {
          baseRev = nextRev
          return
        }
        if (result === 'missing') throw new Error('这份内容已经被删除，没法保存')
        conflicted = true
      } finally {
        writing = false
      }
      // 马上另存，免得用户还没选就把页面关了
      try {
        undoStash = await source.stash(doc, 'here')
      } finally {
        if (active) options.onConflict()
      }
      if (!active) options.onLost()
      throw new DocConflictError()
    },

    checkExternal: async (rev, isDirty) => {
      if (rev === baseRev) return
      const before = baseRev
      // 通知里带的可能是旧内容，重新读一次；读的过程中这里又有改动或保存，就留给保存时处理
      const record = await source.read()
      if (!record || !active || writing || conflicted || isDirty()) return
      if (baseRev !== before || record.rev === baseRev) return
      load(record)
      options.onReloaded()
    },

    resolve: async (side) => {
      const record = await source.read()
      if (!record) throw new Error('这份内容已经被删除')
      if (side === 'other') {
        const { doc } = store.getState()
        if (!undoStash && doc) await source.stash(doc, 'here')
        load(record)
      } else {
        await source.stash(source.toDoc(record, null), 'other')
        baseRev = record.rev
        await undoStash?.()
      }
      undoStash = null
      conflicted = false
    },

    setActive: (value) => {
      active = value
    },
  }
}
