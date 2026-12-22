import { describe, expect, it } from 'vitest'
import type { Lorebook } from '../../src/core/card/types'
import { createEntry } from '../../src/core/lorebook/entry'
import { lorebookToWorld, parseLorebookJson } from '../../src/core/lorebook/world'

const OLD_FILTER = { isExclude: false, names: ['艾琳'], tags: ['tag-1'] }
const NEW_FILTER = [{ type: 'character', name: '艾琳', state: 'required' }]

function stWorld(extra: Record<string, unknown> = {}, top: Record<string, unknown> = {}) {
  return {
    ...top,
    entries: {
      0: { uid: 0, key: ['灯塔'], keysecondary: [], comment: '灯塔', content: '海边的灯塔', selective: true, order: 100, position: 0, displayIndex: 0, ...extra },
    },
  }
}

const roundtrip = (world: unknown) => {
  const { book, format } = parseLorebookJson(JSON.stringify(world), '测试')
  expect(format).toBe('st-world')
  return { book, world: JSON.parse(JSON.stringify(lorebookToWorld(book))) as ReturnType<typeof lorebookToWorld> }
}

describe('ST 世界书 JSON 往返不丢字段', () => {
  it('触发类型和忽略预算存进 extensions，触发模拟能读到，导出时写回原位', () => {
    const { book, world } = roundtrip(stWorld({ triggers: ['normal', 'swipe'], ignoreBudget: true }))
    expect(book.entries[0].extensions.triggers).toEqual(['normal', 'swipe'])
    expect(book.entries[0].extensions.ignore_budget).toBe(true)
    expect(world.entries['0'].triggers).toEqual(['normal', 'swipe'])
    expect(world.entries['0'].ignoreBudget).toBe(true)
  })

  it.each([
    ['1.19 及以前的对象格式', OLD_FILTER],
    ['1.20 起的数组格式', NEW_FILTER],
  ])('角色过滤原样保留：%s', (_name, characterFilter) => {
    const { book, world } = roundtrip(stWorld({ characterFilter }))
    expect(book.entries[0].character_filter).toEqual(characterFilter)
    expect(world.entries['0'].characterFilter).toEqual(characterFilter)
    expect('character_filter' in world.entries['0']).toBe(false)
  })

  it('没有角色过滤时不凭空加字段', () => {
    const { book, world } = roundtrip(stWorld())
    expect('character_filter' in book.entries[0]).toBe(false)
    expect('characterFilter' in world.entries['0']).toBe(false)
  })

  it('不认识的条目字段和世界书字段都保留', () => {
    const { world } = roundtrip(stWorld({ someFutureField: { a: [1] } }, { customTop: 1, extensions: { plugin: { on: true } } }))
    expect(world.entries['0'].someFutureField).toEqual({ a: [1] })
    expect(world.customTop).toBe(1)
    expect(world.extensions).toEqual({ plugin: { on: true } })
  })

  it('丢弃 originalData：ST 存卡时会用这份旧副本盖掉改过的条目', () => {
    const { book, world } = roundtrip(stWorld({}, { originalData: { entries: [] } }))
    expect('originalData' in book).toBe(false)
    expect('originalData' in world).toBe(false)
  })

  it('旧版本导出的世界书只在 extensions 里有触发类型时也能读回来', () => {
    const { world } = roundtrip(stWorld({ extensions: { triggers: ['quiet'], ignore_budget: true } }))
    expect(world.entries['0'].triggers).toEqual(['quiet'])
    expect(world.entries['0'].ignoreBudget).toBe(true)
  })

  it('卡内世界书 → ST 世界书 → 卡内世界书，规范字段和书的设置都在', () => {
    const entry = { ...createEntry([], { comment: '灯塔', keys: ['灯塔'], content: '内容' }), name: '规范名', priority: 5, case_sensitive: true }
    const book: Lorebook = { name: '书', description: '说明', scan_depth: 3, token_budget: 500, extensions: {}, entries: [entry] }
    const { book: back } = roundtrip(lorebookToWorld(book))
    expect(back).toMatchObject({ description: '说明', scan_depth: 3, token_budget: 500 })
    expect(back.entries[0]).toMatchObject({ name: '规范名', priority: 5, case_sensitive: true, comment: '灯塔', content: '内容' })
  })
})
