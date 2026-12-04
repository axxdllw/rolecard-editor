import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createEmptyCard } from '../../src/core/card/create'
import { createEntry } from '../../src/core/lorebook/entry'
import { convertOutside, planConversion, PROTECT_CODE, textChanges, VARIABLE_ENTRY } from '../../src/core/search/convert'
import { applyReplacements, collectTextSlots } from '../../src/core/search/search'
import { loadChineseConverter } from '../../src/core/text/chinese'

/** 按改动把原文还原成转换后的样子，检查改动位置算得对 */
function applyChanges(text: string, changes: Array<{ start: number; end: number; text: string }>): string {
  let out = text
  for (const c of [...changes].sort((a, b) => b.start - a.start)) out = out.slice(0, c.start) + c.text + out.slice(c.end)
  return out
}

describe('简繁转换', () => {
  it('OpenCC 各方向能用', async () => {
    expect((await loadChineseConverter('s2tw'))('汉语的后台')).toBe('漢語的後臺')
    expect((await loadChineseConverter('s2twp'))('软件和内存')).toBe('軟體和記憶體')
    expect((await loadChineseConverter('s2hk'))('里面')).toBe('裏面')
    expect((await loadChineseConverter('tw2s'))('軟體和記憶體')).toBe('软件和内存')
    expect((await loadChineseConverter('hk2s'))('裏面')).toBe('里面')
  })

  it('改动位置：逐字转换的行挨得近的改动合并，不跨行', () => {
    const before = '这是一个很长很长的句子，后面还有一些没有变化的英文 ABCDEFG 然后再变\n第二行开头变了'
    const after = '這是一個很長很長的句子，後面還有一些沒有變化的英文 ABCDEFG 然後再變\n第二行開頭變了'
    const changes = textChanges(before, after)
    expect(applyChanges(before, changes)).toBe(after)
    expect(changes.every((c) => !before.slice(c.start, c.end).includes('\n'))).toBe(true)
    expect(changes.length).toBeLessThan(6)
  })

  it('改动位置：长度变化的行也能还原', async () => {
    const convert = await loadChineseConverter('s2twp')
    const before = '打开软件，内存不足。\n{{char}} 看了看屏幕上的<b>信息</b>。\n没变的English行'
    const after = convert(before)
    expect(after).not.toBe(before)
    expect(applyChanges(before, textChanges(before, after))).toBe(after)
    expect(textChanges('一样', '一样')).toEqual([])
  })

  it('EJS 代码和 {{…}} 宏里的变量名不转换', async () => {
    const convert = await loadChineseConverter('s2tw')
    const text = "<%_ if (getvar('stat_data.体力') > 10) { _%>\n体力充沛\n<%_ } _%>\n{{getvar::体力}}点体力"
    expect(convertOutside(text, convert, PROTECT_CODE)).toBe("<%_ if (getvar('stat_data.体力') > 10) { _%>\n體力充沛\n<%_ } _%>\n{{getvar::体力}}點體力")
    const card = createEmptyCard('x')
    card.data.description = text
    const plan = planConversion(collectTextSlots(card).filter((s) => s.label === '角色描述'), convert, { protect: PROTECT_CODE })
    expect(plan.every((p) => !p.hit.match.includes('stat_data') && !p.hit.match.includes('getvar'))).toBe(true)
    expect(VARIABLE_ENTRY.test('[InitVar] 初始变量')).toBe(true)
    expect(VARIABLE_ENTRY.test('普通条目')).toBe(false)
  })

  it('整卡转换：命中带位置和上下文，应用后与直接转换一致，关键词也会转换', async () => {
    const convert = await loadChineseConverter('s2tw')
    const card = createEmptyCard('艾琳')
    card.data.description = '{{char}}是一个温柔的魔法师。\n她喜欢看书。'
    card.data.first_mes = '<div class="note">欢迎来到图书馆</div>'
    const entry = createEntry([], { comment: '图书馆', keys: ['图书馆', 'library'], content: '图书馆里有很多古书。' })
    card.data.character_book = { name: '设定', entries: [entry], extensions: {} }

    const plan = planConversion(collectTextSlots(card), convert)
    expect(plan.length).toBeGreaterThan(0)
    expect(new Set(plan.map((p) => p.hit.id)).size).toBe(plan.length)
    const first = plan.find((p) => p.hit.label === '角色描述')!
    expect(first.hit.match).not.toBe(first.replacement)

    const next = produce(card, (d) => void applyReplacements(d, plan.map((p) => ({ hit: p.hit, text: p.replacement }))))
    expect(next.data.description).toBe(convert(card.data.description))
    expect(next.data.first_mes).toBe('<div class="note">歡迎來到圖書館</div>')
    expect(next.data.character_book!.entries[0].keys).toEqual(['圖書館', 'library'])
    expect(next.data.character_book!.entries[0].content).toBe('圖書館裡有很多古書。')
  })
})
