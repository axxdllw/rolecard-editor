import { describe, expect, it } from 'vitest'
import {
  buildStageTemplate,
  defaultStages,
  getByPath,
  getterFor,
  listStatVariables,
  parseLiteral,
  pickStage,
  stageWarnings,
  type StageBlock,
} from '../../src/core/mvu/stages'

const stat = {
  艾琳: { 好感度: 50, 心情: '开心', 在场: true, 旧格式: [30, '0-100'] },
  'a.b': { c: 1 },
  $meta: { x: 1 },
  _hidden: 2,
  列表: [1, 2, 3],
}

const block: StageBlock = {
  path: '艾琳.好感度',
  stages: [
    { op: 'gte', value: '80', content: '亲密' },
    { op: 'range', value: '40', to: '80', content: '友好' },
  ],
  fallback: '冷淡',
}

describe('按变量分阶段', () => {
  it('列出可用变量：旧格式取 [0]、特殊键用方括号、跳过元数据和普通数组', () => {
    expect(listStatVariables(stat)).toEqual([
      { path: '艾琳.好感度', value: 50 },
      { path: '艾琳.心情', value: '开心' },
      { path: '艾琳.在场', value: true },
      { path: '艾琳.旧格式[0]', value: 30 },
      { path: '["a.b"].c', value: 1 },
    ])
  })

  it('按路径取值', () => {
    expect(getByPath(stat, '艾琳.好感度')).toBe(50)
    expect(getByPath(stat, '艾琳.旧格式[0]')).toBe(30)
    expect(getByPath(stat, '["a.b"].c')).toBe(1)
    expect(getByPath(stat, '艾琳.不存在.x')).toBeUndefined()
  })

  it('getvar 的路径以 stat_data 开头，引号会转义', () => {
    expect(getterFor('艾琳.好感度')).toBe("getvar('stat_data.艾琳.好感度')")
    expect(getterFor('["a.b"].c')).toBe(`getvar('stat_data["a.b"].c')`)
    expect(getterFor("it's")).toBe("getvar('stat_data.it\\'s')")
  })

  it('生成 if / else if / else 结构', () => {
    expect(buildStageTemplate(block)).toBe(
      [
        "<%_ if (getvar('stat_data.艾琳.好感度') >= 80) { _%>",
        '亲密',
        "<%_ } else if (getvar('stat_data.艾琳.好感度') >= 40 && getvar('stat_data.艾琳.好感度') < 80) { _%>",
        '友好',
        '<%_ } else { _%>',
        '冷淡',
        '<%_ } _%>',
      ].join('\n'),
    )
  })

  it('没有“其他情况”时不生成 else；文字用 ===、数字用 ==', () => {
    const code = buildStageTemplate({
      path: '艾琳.心情',
      stages: [
        { op: 'eq', value: "开'心", content: 'A\n' },
        { op: 'eq', value: '3', content: 'B' },
        { op: 'neq', value: 'true', content: 'C' },
      ],
      fallback: '',
    })
    expect(code).toContain("=== '开\\'心'")
    expect(code).toContain('== 3)')
    expect(code).toContain('!== true)')
    expect(code).not.toContain('else {')
    expect(code.endsWith('C\n<%_ } _%>')).toBe(true)
    expect(buildStageTemplate({ path: '', stages: block.stages, fallback: '' })).toBe('')
    expect(buildStageTemplate({ path: 'x', stages: [], fallback: 'y' })).toBe('')
  })

  it('模拟：从上到下取第一个满足的段，和 JS 比较规则一致', () => {
    expect(pickStage(block, 95)).toBe(0)
    expect(pickStage(block, 80)).toBe(0)
    expect(pickStage(block, 79)).toBe(1)
    expect(pickStage(block, '60')).toBe(1)
    expect(pickStage(block, 10)).toBe(-1)
    expect(pickStage(block, undefined)).toBe(-1)
    const eq: StageBlock = { path: 'x', stages: [{ op: 'eq', value: '50', content: '' }, { op: 'eq', value: '开心', content: '' }], fallback: '' }
    expect(pickStage(eq, '50')).toBe(0)
    expect(pickStage(eq, '开心')).toBe(1)
    expect(pickStage(eq, '开心 ')).toBe(-1)
  })

  it('字面量：数字、布尔，其余当文字', () => {
    expect(parseLiteral(' 12.5 ')).toBe(12.5)
    expect(parseLiteral('-3')).toBe(-3)
    expect(parseLiteral('true')).toBe(true)
    expect(parseLiteral('12a')).toBe('12a')
    expect(parseLiteral('')).toBe('')
  })

  it('提醒：阈值从小到大排、值没填', () => {
    const bad: StageBlock = {
      path: 'x',
      stages: [
        { op: 'gte', value: '20', content: '' },
        { op: 'gte', value: '80', content: '' },
        { op: 'range', value: '1', content: '' },
      ],
      fallback: '',
    }
    const warnings = stageWarnings(bad)
    expect(warnings.some((w) => w.startsWith('第 2 段会被第 1 段先接住'))).toBe(true)
    expect(warnings.some((w) => w.includes('第 3 段的区间没填上界'))).toBe(true)
    expect(stageWarnings(block)).toEqual([])
  })

  it('默认分段按变量类型', () => {
    expect(defaultStages(50).map((s) => s.value)).toEqual(['80', '50', '20'])
    expect(defaultStages(true)).toEqual([{ op: 'eq', value: 'true', content: '' }])
    expect(defaultStages('开心')[0].value).toBe('开心')
  })
})
