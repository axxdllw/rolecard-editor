import { describe, expect, it, vi } from 'vitest'
import { createEmptyCard } from '../../src/core/card/create'
import { createEntry } from '../../src/core/lorebook/entry'
import { makeCardDoc } from '../../src/features/editor/cardDoc'
import { createDocStore } from '../../src/features/editor/docStore'
import { createDocSync, DocConflictError, type DocSource } from '../../src/features/editor/docSync'

interface Doc {
  text: string
}
interface Row {
  rev?: string
  text: string
}

/** 模拟一个库和打开同一份内容的一个标签页 */
function openTab(db: { row: Row | undefined }) {
  const store = createDocStore<Doc>()
  store.getState().load({ text: db.row!.text })
  const stashed: Array<{ side: string; text: string }> = []
  const events: string[] = []
  const source: DocSource<Doc, Row> = {
    read: async () => (db.row ? { ...db.row } : undefined),
    toDoc: (row) => ({ text: row.text }),
    write: async (doc, baseRev, nextRev) => {
      if (!db.row) return 'missing'
      if (db.row.rev !== baseRev) return 'conflict'
      db.row = { rev: nextRev, text: doc.text }
      return 'saved'
    },
    stash: async (doc, side) => {
      const item = { side, text: doc.text }
      stashed.push(item)
      return async () => void stashed.splice(stashed.indexOf(item), 1)
    },
  }
  const sync = createDocSync({
    store,
    source,
    rev: db.row!.rev,
    onConflict: () => events.push('conflict'),
    onReloaded: () => events.push('reloaded'),
    onLost: () => events.push('lost'),
  })
  let saved = 0
  const dirty = () => store.getState().version !== saved
  return {
    sync,
    stashed,
    events,
    source,
    text: () => store.getState().doc!.text,
    type: (text: string) => store.getState().update((d) => void (d.text = text)),
    save: async () => {
      const { doc, version } = store.getState()
      await sync.save(doc!)
      saved = version
    },
    /** 收到库里内容变化的通知 */
    notify: async (rev = db.row?.rev) => {
      await sync.checkExternal(rev, dirty)
      if (store.getState().version === 0) saved = 0
    },
  }
}

describe('同一份内容在两个标签页里编辑', () => {
  it('这里没有未保存的改动时，直接换成别处保存的内容', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const a = openTab(db)
    const b = openTab(db)
    a.type('A 写的')
    await a.save()
    await b.notify()
    expect(b.text()).toBe('A 写的')
    expect(b.events).toEqual(['reloaded'])
    // 接着在 B 里改，A 的内容不会丢，也不算冲突
    b.type('A 写的，B 补充')
    await b.save()
    expect(db.row!.text).toBe('A 写的，B 补充')
    expect(b.stashed).toEqual([])
  })

  it('自己保存引起的通知不会重新载入', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const a = openTab(db)
    a.type('1')
    await a.save()
    await a.notify()
    expect(a.events).toEqual([])
    a.type('2')
    await a.save()
    expect(db.row!.text).toBe('2')
  })

  it('晚到的旧通知不会把内容换回去', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const a = openTab(db)
    a.type('新的')
    await a.save()
    await a.notify('早就过时的版本号')
    expect(a.text()).toBe('新的')
    expect(a.events).toEqual([])
  })

  it('两边都改了：不覆盖别处的内容，先另存这里的，再等用户选', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const a = openTab(db)
    const b = openTab(db)
    a.type('A')
    b.type('B')
    await a.save()
    await b.notify()
    expect(b.text(), '有改动时不会直接换掉').toBe('B')
    await expect(b.save()).rejects.toBeInstanceOf(DocConflictError)
    expect(db.row!.text).toBe('A')
    expect(b.events).toEqual(['conflict'])
    expect(b.stashed).toEqual([{ side: 'here', text: 'B' }])
    // 还没选之前不会再写，也不会重复另存
    await expect(b.save()).rejects.toBeInstanceOf(DocConflictError)
    expect(b.stashed).toHaveLength(1)
  })

  it('选用别处的：载入那边的内容，这里的留在另存里', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const [a, b] = [openTab(db), openTab(db)]
    a.type('A')
    b.type('B')
    await a.save()
    await b.save().catch(() => {})
    await b.sync.resolve('other')
    expect(b.text()).toBe('A')
    expect(b.stashed).toEqual([{ side: 'here', text: 'B' }])
    b.type('A+')
    await b.save()
    expect(db.row!.text).toBe('A+')
  })

  it('选用这里的：别处的内容另存，再保存一次就写进去，不留多余的副本', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const [a, b] = [openTab(db), openTab(db)]
    a.type('A')
    b.type('B')
    await a.save()
    await b.save().catch(() => {})
    await b.sync.resolve('here')
    await b.save()
    expect(db.row!.text).toBe('B')
    expect(b.stashed).toEqual([{ side: 'other', text: 'A' }])
  })

  it('页面已经关掉才发现冲突：内容另存并提示，不弹选择框', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const [a, b] = [openTab(db), openTab(db)]
    a.type('A')
    b.type('B')
    await a.save()
    b.sync.setActive(false)
    await b.save().catch(() => {})
    expect(b.events).toEqual(['lost'])
    expect(b.stashed).toEqual([{ side: 'here', text: 'B' }])
  })

  it('页面关掉以后不再往编辑器里载入内容', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const [a, b] = [openTab(db), openTab(db)]
    a.type('A')
    await a.save()
    b.sync.setActive(false)
    await b.notify()
    expect(b.text()).toBe('初始')
  })

  it('另存失败时仍然弹选择框，选用别处的之前会再存一次', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const [a, b] = [openTab(db), openTab(db)]
    a.type('A')
    b.type('B')
    await a.save()
    vi.spyOn(b.source, 'stash').mockRejectedValueOnce(new Error('空间不足'))
    await expect(b.save()).rejects.toThrow('空间不足')
    expect(b.events).toEqual(['conflict'])
    await b.sync.resolve('other')
    expect(b.stashed).toEqual([{ side: 'here', text: 'B' }])
    expect(b.text()).toBe('A')
  })

  it('内容已经被删除时保存报错，不假装保存成功', async () => {
    const db = { row: { text: '初始' } as Row | undefined }
    const a = openTab(db)
    a.type('A')
    db.row = undefined
    await expect(a.save()).rejects.toThrow('已经被删除')
  })
})

describe('重新载入时的条目 key', () => {
  it('没变的条目沿用原来的 key，新条目换新 key', () => {
    const card = createEmptyCard('艾琳', 'plain')
    const first = createEntry([], { comment: '一' })
    const second = createEntry([first], { comment: '二' })
    card.data.character_book = { name: '', extensions: {}, entries: [first, second] }
    const doc = makeCardDoc(card)
    const next = structuredClone(card)
    next.data.character_book!.entries[1].content = '改过'
    next.data.character_book!.entries.push(createEntry(next.data.character_book!.entries, { comment: '三' }))
    const reloaded = makeCardDoc(next, doc)
    expect(reloaded.entryKeys.slice(0, 2)).toEqual(doc.entryKeys)
    expect(new Set(reloaded.entryKeys).size).toBe(3)
  })
})
