import { describe, expect, it } from 'vitest'
import { createEmptyCard } from '../../src/core/card/create'
import {
  EMPTY_FILTER,
  bigrams,
  familyKey,
  familyName,
  findSimilarCard,
  groupFamilies,
  matchesFilter,
  similarity,
  sortCards,
  type OrganizableCard,
} from '../../src/core/library/organize'

let seq = 0
function record(name: string, patch: Partial<OrganizableCard> = {}): OrganizableCard {
  seq++
  return {
    id: `c${seq}`,
    card: createEmptyCard(name),
    name,
    localTags: [],
    sourceFormat: 'png',
    stats: { entries: 0, regex: 0, greetings: 1, constantTokens: 500 },
    createdAt: seq,
    updatedAt: seq,
    ...patch,
  }
}

describe('归组名字', () => {
  it('去掉版本号、括号说明和副本', () => {
    for (const name of ['弗洛洛', '弗洛洛 v2', '弗洛洛V1.3', '弗洛洛（完整版）', '弗洛洛【修改】', '弗洛洛 副本', '弗洛洛2', '弗洛洛 ver.3']) {
      expect(familyName(name)).toBe('弗洛洛')
    }
    expect(familyName('Alice Smith (NSFW) v2')).toBe('alicesmith')
  })

  it('整个名字都像版本号时保留原样', () => {
    expect(familyName('2077')).toBe('2077')
  })

  it('手动分组优先', () => {
    expect(familyKey({ name: '赛琳', family: 'name:弗洛洛' })).toBe('name:弗洛洛')
    expect(familyKey({ name: '赛琳 v2' })).toBe('name:赛琳')
  })
})

describe('筛选', () => {
  it('标签同时满足 / 任一满足', () => {
    const r = record('A', { localTags: ['女', '奇幻'] })
    expect(
      matchesFilter(r, {
        ...EMPTY_FILTER,
        tags: ['女', '科幻'],
        tagMode: 'all',
      }),
    ).toBe(false)
    expect(
      matchesFilter(r, {
        ...EMPTY_FILTER,
        tags: ['女', '科幻'],
        tagMode: 'any',
      }),
    ).toBe(true)
  })

  it('按世界书、token 区间、来源和置顶', () => {
    const r = record('A', {
      stats: { entries: 3, regex: 0, greetings: 1, constantTokens: 2500 },
      sourceFormat: 'json',
      pinned: true,
    })
    expect(matchesFilter(r, { ...EMPTY_FILTER, features: ['lorebook'] })).toBe(true)
    expect(matchesFilter(r, { ...EMPTY_FILTER, features: ['regex'] })).toBe(false)
    expect(matchesFilter(r, { ...EMPTY_FILTER, tokenRanges: ['1k-3k'] })).toBe(true)
    expect(matchesFilter(r, { ...EMPTY_FILTER, tokenRanges: ['lt1k', 'gt8k'] })).toBe(false)
    expect(matchesFilter(r, { ...EMPTY_FILTER, formats: ['png'] })).toBe(false)
    expect(matchesFilter(record('B'), { ...EMPTY_FILTER, pinnedOnly: true })).toBe(false)
  })
})

describe('排序和归组', () => {
  it('置顶的在前，其余按所选方式', () => {
    const a = record('甲', { updatedAt: 1 })
    const b = record('乙', { updatedAt: 3 })
    const c = record('丙', { updatedAt: 2, pinned: true })
    expect(sortCards([a, b, c], 'updatedAt').map((r) => r.name)).toEqual(['丙', '乙', '甲'])
    const d = record('丁', {
      stats: { entries: 0, regex: 0, greetings: 1, constantTokens: 9000 },
    })
    expect(sortCards([a, d], 'tokens')[0].name).toBe('丁')
  })

  it('同一角色的版本归成一组，组的顺序跟随第一张', () => {
    const list = [record('弗洛洛 v2'), record('赛琳'), record('弗洛洛'), record('别名', { family: 'name:赛琳' })]
    const groups = groupFamilies(list)
    expect(groups.map((g) => g.cards.map((c) => c.name))).toEqual([
      ['弗洛洛 v2', '弗洛洛'],
      ['赛琳', '别名'],
    ])
  })
})

describe('内容相似度', () => {
  const text = '弗洛洛是一位来自北境的冰系魔法师，性格冷淡但内心温柔，喜欢在雪夜里独自看星星，讨厌吵闹的酒馆。'

  it('改名后内容相同的卡能找出来，无关的卡不会', () => {
    const a = record('弗洛洛')
    a.card.data.description = text
    const b = record('赛琳')
    b.card.data.description = '赛琳是港口城市的商人，精明能干，总是带着一本厚厚的账簿四处奔走。'
    const incoming = createEmptyCard('冰之魔女')
    incoming.data.description = text + '她最近开始学习做饭。'
    const found = findSimilarCard(incoming, [a, b])
    expect(found?.record.name).toBe('弗洛洛')
    expect(found!.score).toBeGreaterThan(0.8)
  })

  it('内容太短时不比较', () => {
    expect(findSimilarCard(createEmptyCard('X'), [record('Y')])).toBeNull()
  })

  it('Jaccard', () => {
    expect(similarity(bigrams('abcd'), bigrams('abcd'))).toBe(1)
    expect(similarity(bigrams('abcd'), bigrams('wxyz'))).toBe(0)
  })
})
