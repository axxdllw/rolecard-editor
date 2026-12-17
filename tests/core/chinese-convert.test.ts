import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createEmptyCard } from '../../src/core/card/create'
import { createEntry } from '../../src/core/lorebook/entry'
import { convertOutside, planConversion, PROTECT_CODE, textChanges, VARIABLE_ENTRY } from '../../src/core/search/convert'
import { createScriptProtector } from '../../src/core/search/convertScript'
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

  it('酒馆助手脚本：只转注释和界面文字，变量名、变量取值、按钮名保持原样', async () => {
    const convert = await loadChineseConverter('s2tw')
    const schema = [
      '// 变量结构',
      'registerMvuSchema(z.object({',
      "  好感度: z.coerce.number().describe('角色对你的好感').prefault(0),",
      "  状态: z.enum(['未触发', '进行中']).prefault('未触发'),",
      "  '当前时间': z.string().prefault('清晨'),",
      '}))',
    ].join('\n')
    const ui = [
      '/* 状态栏面板 */',
      "const 标题 = '设置'",
      "eventOn(getButtonEvent('打开面板'), () => {",
      "  const data = getVariables({ type: 'message' }).stat_data",
      "  if (data.状态 === '未触发') toastr.info('剧情还没开始')",
      "  if (_.get(data, '世界.天气') === '晴转多云') return data['好感度'] + _.get(data, '当前时间')",
      '  $(\'body\').append(`<div title="设置">当前时间：${data.当前时间}，好感度 ${data.stat_data.好感度}</div>`)',
      '})',
    ].join('\n')
    const card = createEmptyCard('x')
    card.data.extensions.tavern_helper = {
      scripts: [
        { type: 'script', enabled: true, name: '变量结构', id: 'a', content: schema, info: '', button: { enabled: true, buttons: [] }, data: {} },
        { type: 'script', enabled: true, name: '状态栏', id: 'b', content: ui, info: '点按钮打开面板', button: { enabled: true, buttons: [{ name: '打开面板', visible: true }] }, data: {} },
      ],
      variables: {},
    }
    const initvar = createEntry([], { comment: '[initvar] 初始变量', content: '世界:\n  天气: 晴转多云\n' })
    card.data.character_book = { entries: [initvar], extensions: {} }

    expect(collectTextSlots(card).some((s) => s.group === '脚本')).toBe(false)
    const slots = collectTextSlots(card, { scripts: true }).filter((s) => s.group === '脚本')
    expect(slots.map((s) => s.label)).toEqual([
      '脚本 · 变量结构 · 名称',
      '脚本 · 变量结构 · 作者说明',
      '脚本 · 变量结构 · 代码',
      '脚本 · 状态栏 · 名称',
      '脚本 · 状态栏 · 作者说明',
      '脚本 · 状态栏 · 代码',
    ])

    const plan = planConversion(slots, convert, { protect: PROTECT_CODE, protectRanges: createScriptProtector(card) })
    const next = produce(card, (d) => void applyReplacements(d, plan.map((p) => ({ hit: p.hit, text: p.replacement }))))
    const [a, b] = (next.data.extensions.tavern_helper as { scripts: Array<Record<string, unknown>> }).scripts
    expect(a.content).toBe(schema.replace('变量结构', '變量結構').replace('角色对你的好感', '角色對你的好感'))
    expect(b.content).toBe(
      ui
        .replace('状态栏面板', '狀態欄面板')
        .replace("'设置'", "'設置'")
        .replace('剧情还没开始', '劇情還沒開始')
        .replace('title="设置">当前时间', 'title="設置">當前時間'),
    )
    expect([a.name, b.name, b.info]).toEqual(['變量結構', '狀態欄', '點按鈕打開面板'])
    expect(b.button).toEqual({ enabled: true, buttons: [{ name: '打开面板', visible: true }] })
  })
})
