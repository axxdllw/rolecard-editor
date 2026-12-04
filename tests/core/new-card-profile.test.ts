import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { buildDraftCardRequest } from '../../src/core/ai/tasks/draftCard'
import { isClicheName, NAME_STYLES, nameTable, randomName } from '../../src/core/card/names'
import {
  DEFAULT_PROFILE_SECTIONS,
  filledCount,
  isChipOn,
  PROFILE_SECTIONS,
  profileSummary,
  renderProfile,
  splitValues,
  toggleChip,
} from '../../src/core/card/profile'

const values = {
  name: '艾琳',
  gender: '女性',
  hair: '银白、长直发',
  traits: '嘴硬心软、毒舌',
  background: '出身没落贵族。\n现在在边境当赏金猎人。',
  relationship: '搭档',
  catchphrase: '自称: 本小姐',
}
const ALL = PROFILE_SECTIONS.map((s) => s.id)

/** 简单的伪随机，测试结果可复现 */
function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
}

describe('快速设定', () => {
  it('候选词：单选替换，多选追加/取消', () => {
    expect(toggleChip('', '女性', true)).toBe('女性')
    expect(toggleChip('女性', '男性', true)).toBe('男性')
    expect(toggleChip('男性', '男性', true)).toBe('')
    expect(toggleChip('温柔', '毒舌')).toBe('温柔、毒舌')
    expect(toggleChip('温柔、毒舌', '温柔')).toBe('毒舌')
    expect(isChipOn('温柔，毒舌', '毒舌')).toBe(true)
    expect(splitValues(' a、b ,c；\nd ')).toEqual(['a', 'b', 'c', 'd'])
  })

  // 酒馆先替换 {{char}}、{{user}} 再发给模型，所以按替换后的文本检查 YAML
  const substitute = (text: string) => text.replaceAll('{{char}}', '艾琳').replaceAll('{{user}}', '旅人')

  it('YAML：基本信息在顶层，列表、多行、带冒号的值都能被正确解析', () => {
    const text = renderProfile('yaml', ALL, values)
    const data = parse(substitute(text)) as Record<string, Record<string, unknown>>
    const char = data['艾琳']
    expect(char.name).toBe('艾琳')
    expect(char.gender).toBe('女性')
    expect((char.appearance as Record<string, unknown>).hair).toBe('银白、长直发')
    expect((char.personality as Record<string, unknown>).traits).toEqual(['嘴硬心软', '毒舌'])
    expect((char.speech as Record<string, unknown>).catchphrase).toBe('自称: 本小姐')
    expect(char.background).toBe('出身没落贵族。\n现在在边境当赏金猎人。\n')
    expect((char['relationship_with_旅人'] as Record<string, unknown>).relationship).toBe('搭档')
  })

  it('YAML：没填的留空当骨架，空列表留一个空项', () => {
    const text = renderProfile('yaml', DEFAULT_PROFILE_SECTIONS, {})
    expect(text).toContain('  age: \n')
    expect(text).toMatch(/ {4}traits:\n {6}- \n/)
    expect(() => parse(substitute(text))).not.toThrow()
  })

  it('XML、纯文本、W++ 都按栏目输出，只输出勾选的栏目', () => {
    const sections = ['basic', 'appearance', 'background']
    const xml = renderProfile('xml', sections, values)
    expect(xml).toContain('<appearance>\n身形：\n头发：银白、长直发\n眼睛：')
    expect(xml).toContain('<background>\n出身没落贵族。\n现在在边境当赏金猎人。\n</background>')
    expect(xml).not.toContain('personality')
    expect(xml.startsWith('<{{char}}>') && xml.trim().endsWith('</{{char}}>')).toBe(true)

    const plain = renderProfile('plain', sections, values)
    expect(plain).toContain('【基本信息】\n姓名：艾琳\n性别：女性')
    expect(plain).toContain('【背景】\n出身没落贵族。')

    const wpp = renderProfile('wpp', [...sections, 'personality', 'relationship'], values)
    expect(wpp).toContain('Hair("银白" + "长直发")')
    expect(wpp).toContain('Traits("嘴硬心软" + "毒舌")')
    expect(wpp).toContain('Background("出身没落贵族。；现在在边境当赏金猎人。")')
    expect(wpp).toContain('Relationship_with_user("搭档")')
    expect(wpp).toContain('Age("")')
  })

  it('没勾选栏目时为空；已填内容汇总给 AI', () => {
    expect(renderProfile('yaml', [], values)).toBe('')
    const summary = profileSummary(ALL, values)
    expect(summary).toContain('基本信息 · 性别：女性')
    expect(summary).toContain('外貌 · 头发：银白、长直发')
    expect(summary).toContain('背景：\n出身没落贵族。')
    expect(summary).not.toContain('年龄')
    // 姓名不算在已填项里
    expect(filledCount(ALL, values)).toBe(6)
    expect(filledCount(['basic'], { name: 'x' })).toBe(0)
  })

  it('字段 key 全局唯一', () => {
    const keys = PROFILE_SECTIONS.flatMap((s) => s.fields.map((f) => f.key))
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('随机起名', () => {
  it('各风格都能起名，格式对', () => {
    const random = seeded(42)
    for (const { value } of NAME_STYLES) {
      for (const gender of ['female', 'male', 'any'] as const) {
        const name = randomName(value, gender, { random })
        expect(name.length).toBeGreaterThan(1)
        if (value === 'western') expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
        if (value === 'western-zh') expect(name).toContain('·')
        if (value === 'modern' || value === 'ancient') expect(name).toMatch(/^[一-龥]{2,4}$/)
      }
    }
  })

  it('避开当前名字', () => {
    let calls = 0
    const random = () => (calls++ < 2 ? 0 : 0.5)
    const first = randomName('modern', 'female', { random: () => 0 })
    expect(randomName('modern', 'female', { random, avoid: first })).not.toBe(first)
  })

  it('词库里没有烂大街的名字', () => {
    for (const { value } of NAME_STYLES) {
      const table = nameTable(value)
      for (const given of [...table.female, ...table.male]) {
        const sample = value === 'western' || value === 'western-zh' ? given : `王${given}`
        expect(isClicheName(sample), `${value}：${given}`).toBe(false)
      }
    }
  })

  it('识别 AI 常用名', () => {
    expect(isClicheName('顾景琛')).toBe(true)
    expect(isClicheName('林晚')).toBe(true)
    expect(isClicheName('欧阳北辰')).toBe(true)
    expect(isClicheName('Elara Blackwood')).toBe(true)
    expect(isClicheName('莱拉·格雷')).toBe(true)
    expect(isClicheName('王浩然')).toBe(false)
    expect(isClicheName('Clara Grey')).toBe(false)
    expect(isClicheName('')).toBe(false)
  })
})

describe('AI 草稿带上已定的设定', () => {
  it('已定的设定写进提示词，一句话可以不填', () => {
    const request = buildDraftCardRequest({ concept: '', style: { label: 'YAML' }, greetings: 1, withLorebook: false, fixed: '外貌 · 头发：银白' })
    const prompt = request.messages[0].content as string
    expect(prompt).toContain('没有额外概要')
    expect(prompt).toContain('# 作者已经定好的设定')
    expect(prompt).toContain('外貌 · 头发：银白')
    const plain = buildDraftCardRequest({ concept: '女剑士', style: { label: 'YAML' }, greetings: 1, withLorebook: false })
    expect(plain.messages[0].content).not.toContain('已经定好的设定')
  })
})
