import { describe, expect, it } from 'vitest'
import { compareVersions, entriesSince, GIT_LOG_FORMAT, groupByDate, parseCommitSubject, parseGitLog } from '../../src/core/changelog'

const record = (hash: string, time: number, date: string, subject: string) => `${hash}\x1f${time}\x1f${date}\x1f${subject}\x1e`

describe('parseCommitSubject', () => {
  it('去掉类型和模块前缀，模块换成中文', () => {
    expect(parseCommitSubject('feat(quick-edit): 全卡简繁转换')).toEqual({ type: 'feat', scope: '快捷修改', text: '全卡简繁转换' })
    expect(parseCommitSubject('fix(novel): 抽取失败时说明原因')).toEqual({ type: 'fix', scope: '小说转卡', text: '抽取失败时说明原因' })
    expect(parseCommitSubject('perf(editor)!: 压缩撤销补丁')).toEqual({ type: 'perf', scope: '编辑页', text: '压缩撤销补丁' })
  })

  it('没有模块或模块不认识时照样收录，只是不带模块名', () => {
    expect(parseCommitSubject('feat: 新功能')).toEqual({ type: 'feat', scope: '', text: '新功能' })
    expect(parseCommitSubject('feat(whatever): 新功能')).toEqual({ type: 'feat', scope: '', text: '新功能' })
  })

  it('跳过文档、杂务、重构和内部模块的改动', () => {
    expect(parseCommitSubject('docs(readme): 补充说明')).toBeNull()
    expect(parseCommitSubject('chore(ci): 新增工作流')).toBeNull()
    expect(parseCommitSubject('refactor(editor): 拆分组件')).toBeNull()
    expect(parseCommitSubject('feat(core): 新增 MVU 变量差异')).toBeNull()
    expect(parseCommitSubject('feat(site): 新增试用介绍页')).toBeNull()
    expect(parseCommitSubject('readme说明修改')).toBeNull()
  })
})

describe('parseGitLog', () => {
  const raw = [
    record('ccdf30b', 300, '2026-12-05', 'docs(readme): 补充说明'),
    record('43acd69', 200, '2026-12-05', 'feat(library): 新建卡支持随机起名'),
    record('ab1380e', 100, '2026-12-04', 'feat(quick-edit): 全卡简繁转换'),
  ].join('\n')

  it('格式和 git 一致：字段用 \\x1f 分隔、记录以 \\x1e 结尾', () => {
    expect(GIT_LOG_FORMAT).toBe('%h%x1f%ct%x1f%cs%x1f%s%x1e')
  })

  it('只留面向用户的改动，保持新的在前', () => {
    expect(parseGitLog(raw)).toEqual([
      { hash: '43acd69', time: 200, date: '2026-12-05', type: 'feat', scope: '卡库', text: '新建卡支持随机起名' },
      { hash: 'ab1380e', time: 100, date: '2026-12-04', type: 'feat', scope: '快捷修改', text: '全卡简繁转换' },
    ])
  })

  it('可以限制条数，没有 git 输出时为空', () => {
    expect(parseGitLog(raw, 1)).toHaveLength(1)
    expect(parseGitLog('')).toEqual([])
  })

  it('按时间取上次之后的改动，按日期分组', () => {
    const entries = parseGitLog(raw)
    expect(entriesSince(entries, 100).map((e) => e.hash)).toEqual(['43acd69'])
    expect(entriesSince(entries, 0)).toHaveLength(2)
    expect(groupByDate(entries).map((g) => [g.date, g.entries.length])).toEqual([
      ['2026-12-05', 1],
      ['2026-12-04', 1],
    ])
  })
})

describe('compareVersions', () => {
  it('按数字逐段比较，忽略 v 前缀和预发布后缀', () => {
    expect(compareVersions('v0.2.0', '0.1.9')).toBeGreaterThan(0)
    expect(compareVersions('v0.1.10', 'v0.1.9')).toBeGreaterThan(0)
    expect(compareVersions('0.1.0', 'v0.1.0')).toBe(0)
    expect(compareVersions('1.0', '1.0.1')).toBeLessThan(0)
    expect(compareVersions('v0.2.0-beta.1', '0.2.0')).toBe(0)
  })
})
