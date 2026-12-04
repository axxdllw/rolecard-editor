import { describe, expect, it } from 'vitest'
import { buildRegexFromSample, guessLabel, guessScriptName, normalizeMarks, type SampleMark } from '../../src/core/regex/fromSample'
import { createRegexScript, firstMatchGroups, regexFromString, runRegexScript } from '../../src/core/regex/regex'

const ctx = { char: '艾琳', user: '旅人' }

/** 在示例里标出某段文字（第 n 次出现） */
function markOf(sample: string, text: string, kind: SampleMark['kind'] = 'capture', nth = 0): SampleMark {
  let from = -1
  for (let i = 0; i <= nth; i++) from = sample.indexOf(text, from + 1)
  if (from < 0) throw new Error(`示例里没有 ${text}`)
  return { start: from, end: from + text.length, kind }
}

function run(findRegex: string, replaceString: string, text: string) {
  return runRegexScript({ ...createRegexScript(), findRegex, replaceString }, text, ctx)
}

describe('从示例生成正则', () => {
  const sample = '前文\n<status>\n好感度: 50\n心情: 开心\n</status>\n后文'

  it('变量变成捕获组，固定文字转义，能匹配示例本身', () => {
    const r = buildRegexFromSample(sample, [markOf(sample, '50'), markOf(sample, '开心')])
    expect(r.warnings).toEqual([])
    expect(r.groups.map((g) => [g.index, g.label, g.sample])).toEqual([
      [1, '好感度', '50'],
      [2, '心情', '开心'],
    ])
    const re = regexFromString(r.findRegex)!
    expect(re.flags).toBe('g')
    expect(re.source).toContain('<\\/status>')
    expect(firstMatchGroups({ ...createRegexScript(), findRegex: r.findRegex }, sample, ctx)).toEqual(['50', '开心'])
  })

  it('换了数值和文字也能匹配；数字变量只匹配数字', () => {
    const r = buildRegexFromSample(sample, [markOf(sample, '50'), markOf(sample, '开心')])
    const other = '前文\n<status>\n好感度: -12.5\n心情: 有点生气\n</status>\n后文'
    expect(run(r.findRegex, '[$1|$2]', other)).toBe('[-12.5|有点生气]')
    const notNumber = '前文\n<status>\n好感度: 很高\n心情: 开心\n</status>\n后文'
    expect(run(r.findRegex, '[$1|$2]', notNumber)).toBe(notNumber)
  })

  it('没设匹配范围时，示例的前后文也是固定文字', () => {
    const r = buildRegexFromSample(sample, [markOf(sample, '50')])
    const noContext = '<status>\n好感度: 1\n心情: 开心\n</status>'
    expect(run(r.findRegex, '$1', noContext)).toBe(noContext)
  })

  it('空白宽松：空格、换行数量不同也能匹配；关掉后要求一模一样', () => {
    const loose = buildRegexFromSample(sample, [markOf(sample, '50')])
    const strict = buildRegexFromSample(sample, [markOf(sample, '50')], { looseSpace: false })
    const messy = '前文\n<status>\n\n  好感度:   7\n心情: 开心\n</status>  \n后文'
    expect(run(loose.findRegex, '$1', messy)).toBe('7')
    expect(run(strict.findRegex, '$1', messy)).toBe(messy)
  })

  it('匹配范围：只用选中的一段，范围外的文字不进正则', () => {
    const start = sample.indexOf('<status>')
    const end = sample.indexOf('</status>') + '</status>'.length
    const r = buildRegexFromSample(sample, [markOf(sample, '50'), markOf(sample, '前文')], { range: { start, end } })
    expect(r.findRegex).not.toContain('前文')
    expect(r.groups).toHaveLength(1)
    expect(run(r.findRegex, '<b>$1</b>', 'xx<status>\n好感度: 99\n心情: 开心\n</status>yy')).toBe('xx<b>99</b>yy')
  })

  it('可变内容只匹配不捕获，“保留原文”模板里去掉它', () => {
    const r = buildRegexFromSample(sample, [markOf(sample, '50'), markOf(sample, '开心', 'skip')])
    expect(r.groups).toHaveLength(1)
    expect(r.keepTemplate).toBe('前文\n<status>\n好感度: $1\n心情: \n</status>\n后文')
  })

  it('末尾的变量用贪婪匹配，不会只匹配到空', () => {
    const s = '旁白：今天下雨了'
    const r = buildRegexFromSample(s, [markOf(s, '今天下雨了')])
    expect(run(r.findRegex, '<i>$1</i>', '旁白：明天会放晴')).toBe('<i>明天会放晴</i>')
  })

  it('多行变量能跨行匹配', () => {
    const s = '<think>\n第一行\n第二行\n</think>正文'
    const inner = '\n第一行\n第二行\n'
    const r = buildRegexFromSample(s, [markOf(s, inner)])
    expect(run(r.findRegex, '[$1]', '<think>\nA\nB\nC\n</think>正文')).toBe('[\nA\nB\nC\n]')
  })

  it('HTML 模板每个变量一行，名字里的 HTML 被转义', () => {
    const s = 'R&D: 1'
    const r = buildRegexFromSample(s, [markOf(s, '1')])
    expect(r.htmlTemplate).toContain('<div><b>R&amp;D</b>：$1</div>')
    const plain = buildRegexFromSample('只有固定文字', [])
    expect(plain.warnings[0]).toContain('还没有标记')
    expect(plain.htmlTemplate).toContain('{{match}}')
  })

  it('正则特殊字符和斜杠都会转义', () => {
    const s = '[HP] (3/5) *加油* $100 ^_^ a.b|c?'
    const r = buildRegexFromSample(s, [markOf(s, '3')])
    expect(regexFromString(r.findRegex)).not.toBeNull()
    expect(run(r.findRegex, '#$1', s)).toBe('#3')
  })

  it('相邻标记之间没有固定文字时给出提醒', () => {
    const s = 'AB-C'
    const r = buildRegexFromSample(s, [
      { start: 0, end: 1, kind: 'capture' },
      { start: 1, end: 2, kind: 'capture' },
    ])
    expect(r.warnings.some((w) => w.includes('没有固定文字'))).toBe(true)
  })

  it('整理标记：裁到范围内，丢掉重叠和空的', () => {
    const marks: SampleMark[] = [
      { start: 5, end: 9, kind: 'capture' },
      { start: 0, end: 3, kind: 'skip' },
      { start: 7, end: 12, kind: 'capture' },
      { start: 20, end: 25, kind: 'capture' },
    ]
    expect(normalizeMarks(marks, { start: 2, end: 15 })).toEqual([
      { start: 2, end: 3, kind: 'skip' },
      { start: 5, end: 9, kind: 'capture' },
    ])
  })

  it('猜变量名和正则名', () => {
    expect(guessLabel('角色状态\n- 心情：')).toBe('心情')
    expect(guessLabel('<b>好感度</b>: ')).toBe('好感度')
    expect(guessLabel('【体力】')).toBe('体力')
    expect(guessLabel('')).toBe('')
    expect(guessScriptName('xx<status>…</status>')).toBe('status 美化')
    expect(guessScriptName('旁白：今天')).toBe('旁白：今天 美化')
  })
})
