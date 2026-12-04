/**
 * 新建卡的「快速设定」：按栏目勾选要写的内容，常用字段带分组候选词，
 * 填好的内容按选中的描述写法（纯文本 / YAML / W++ / XML）生成描述，没填的留空当骨架。
 *
 * 候选词只是起个头，都可以改；性别、年龄这类单选字段点候选词是替换，其余是追加。
 */
import type { DescriptionTemplate } from './create'

export type ProfileFormat = DescriptionTemplate['id']

export interface PresetGroup {
  /** 分组名，如“发色”；只有一组时可以不写 */
  label?: string
  items: string[]
}

export interface ProfileField {
  /** 全局唯一，也是 YAML / W++ 里的键名 */
  key: string
  label: string
  placeholder?: string
  multiline?: boolean
  /** 列表字段：YAML 写成列表、W++ 用 + 连接 */
  list?: boolean
  /** 单选：点候选词替换整个值 */
  single?: boolean
  presets?: PresetGroup[]
}

export interface ProfileSection {
  id: string
  label: string
  /** YAML 键名、XML 标签名 */
  key: string
  defaultOn: boolean
  fields: ProfileField[]
}

export type ProfileValues = Record<string, string>

export const PROFILE_SECTIONS: ProfileSection[] = [
  {
    id: 'basic',
    label: '基本信息',
    key: 'basic_info',
    defaultOn: true,
    fields: [
      { key: 'name', label: '姓名' },
      { key: 'gender', label: '性别', single: true, presets: [{ items: ['女性', '男性', '无性别', '性别不明'] }] },
      { key: 'age', label: '年龄', single: true, presets: [{ items: ['18 岁', '二十出头', '二十七八', '三十多岁', '四十上下', '外表年轻，实际年龄成谜'] }] },
      {
        key: 'identity',
        label: '身份',
        presets: [
          { label: '日常', items: ['大学生', '上班族', '咖啡店店员', '作家', '医生', '警察', '偶像', '画家', '便利店店长'] },
          { label: '奇幻', items: ['冒险者', '骑士', '魔法师', '精灵', '吸血鬼', '女仆', '公主', '佣兵', '炼金术士', '魔王'] },
          { label: '古风', items: ['侠客', '世家千金', '书生', '郎中', '捕快', '将军', '道士', '琴师', '掌柜'] },
        ],
      },
    ],
  },
  {
    id: 'appearance',
    label: '外貌',
    key: 'appearance',
    defaultOn: true,
    fields: [
      {
        key: 'build',
        label: '身形',
        presets: [
          { label: '身高', items: ['娇小', '中等身高', '高挑', '魁梧'] },
          { label: '体型', items: ['纤瘦', '匀称', '丰满', '健壮', '肌肉结实', '微胖'] },
        ],
      },
      {
        key: 'hair',
        label: '头发',
        presets: [
          { label: '发色', items: ['黑发', '深棕', '栗色', '金发', '银白', '浅粉', '雪青', '红发', '挑染'] },
          { label: '发型', items: ['短发', '及肩', '长直发', '微卷', '大波浪', '高马尾', '双马尾', '丸子头', '麻花辫', '狼尾'] },
        ],
      },
      {
        key: 'eyes',
        label: '眼睛',
        presets: [
          { label: '瞳色', items: ['黑瞳', '棕瞳', '琥珀色', '金瞳', '灰蓝', '碧绿', '紫瞳', '红瞳', '异色瞳'] },
          { label: '眼型', items: ['杏眼', '桃花眼', '丹凤眼', '圆眼', '狐狸眼', '下垂眼', '细长眼'] },
          { label: '细节', items: ['长睫毛', '泪痣', '戴眼镜', '黑眼圈'] },
        ],
      },
      { key: 'skin', label: '肤色', presets: [{ items: ['白皙', '象牙白', '小麦色', '蜜色', '古铜色', '苍白'] }] },
      { key: 'features', label: '特征', presets: [{ items: ['尖耳', '兽耳', '尾巴', '角', '翅膀', '疤痕', '纹身', '雀斑', '虎牙', '酒窝'] }] },
    ],
  },
  {
    id: 'outfit',
    label: '服装',
    key: 'outfit',
    defaultOn: false,
    fields: [
      {
        key: 'clothing',
        label: '常穿',
        presets: [
          { label: '日常', items: ['白衬衫', '卫衣', '连衣裙', '西装', '制服', '运动服', '针织开衫', '牛仔外套'] },
          { label: '奇幻/古风', items: ['长袍', '轻甲', '斗篷', '女仆装', '和服', '汉服', '旗袍'] },
        ],
      },
      { key: 'accessories', label: '配饰', presets: [{ items: ['项链', '耳环', '发夹', '发带', '手表', '戒指', '围巾', '帽子', '手套'] }] },
    ],
  },
  {
    id: 'personality',
    label: '性格',
    key: 'personality',
    defaultOn: true,
    fields: [
      {
        key: 'traits',
        label: '关键词',
        list: true,
        presets: [
          { label: '温和', items: ['温柔', '开朗', '认真', '善良', '体贴', '乐观', '天然呆'] },
          { label: '冷淡', items: ['冷静', '寡言', '高冷', '理性', '怕生', '慢热'] },
          { label: '反差', items: ['傲娇', '嘴硬心软', '腹黑', '毒舌', '外冷内热', '笨拙'] },
          { label: '其他', items: ['好奇心强', '自尊心强', '爱逞强', '懒散', '任性', '胆小', '占有欲强'] },
        ],
      },
      { key: 'behavior', label: '具体表现', multiline: true, placeholder: '这些性格在言行上怎么体现，越具体越好演' },
    ],
  },
  {
    id: 'speech',
    label: '说话方式',
    key: 'speech',
    defaultOn: true,
    fields: [
      { key: 'speech_style', label: '语气', list: true, presets: [{ items: ['礼貌客气', '随意口语', '简短冷淡', '元气满满', '慢条斯理', '文绉绉', '爱用反问', '说话带刺'] }] },
      { key: 'catchphrase', label: '口癖', placeholder: '自称、口头禅，例如：自称“本小姐”，句尾爱加“的说”' },
    ],
  },
  {
    id: 'background',
    label: '背景',
    key: 'background',
    defaultOn: true,
    fields: [{ key: 'background', label: '经历', multiline: true, placeholder: '出身、重要经历、现在的处境' }],
  },
  {
    id: 'relationship',
    label: '与 {{user}} 的关系',
    key: 'relationship_with_{{user}}',
    defaultOn: true,
    fields: [
      { key: 'relationship', label: '关系', presets: [{ items: ['初次见面', '青梅竹马', '同学', '同事', '邻居', '搭档', '主仆', '师徒', '上司与下属', '宿敌', '恋人'] }] },
      { key: 'attitude', label: '态度', presets: [{ items: ['信赖', '好奇', '戒备', '依赖', '嫌弃但在意', '暗恋'] }] },
    ],
  },
  {
    id: 'likes',
    label: '喜好与厌恶',
    key: 'likes_and_dislikes',
    defaultOn: false,
    fields: [
      { key: 'likes', label: '喜欢', list: true, placeholder: '用顿号分隔，例如：甜食、下雨天、猫' },
      { key: 'dislikes', label: '讨厌', list: true, placeholder: '用顿号分隔' },
    ],
  },
  {
    id: 'abilities',
    label: '能力',
    key: 'abilities',
    defaultOn: false,
    fields: [{ key: 'abilities', label: '能力', list: true, presets: [{ items: ['剑术', '魔法', '医术', '厨艺', '黑客技术', '乐器', '格斗', '占卜', '驾驶'] }] }],
  },
  {
    id: 'people',
    label: '其他人物',
    key: 'relationships',
    defaultOn: false,
    fields: [{ key: 'people', label: '相关人物', multiline: true, placeholder: '一行一个：名字——和 {{char}} 的关系' }],
  },
  {
    id: 'routine',
    label: '日常作息',
    key: 'daily_routine',
    defaultOn: false,
    fields: [{ key: 'routine', label: '作息', multiline: true, placeholder: '早上……；白天……；晚上……' }],
  },
]

export const DEFAULT_PROFILE_SECTIONS = PROFILE_SECTIONS.filter((s) => s.defaultOn).map((s) => s.id)

/** 按顿号、逗号、分号、换行拆成多项 */
export function splitValues(text: string): string[] {
  return text
    .split(/[、,，;；\n]+/)
    .map((v) => v.trim())
    .filter(Boolean)
}

/** 点一个候选词：单选字段替换；其余字段已有就去掉，没有就追加（顿号分隔） */
export function toggleChip(current: string, item: string, single = false): string {
  if (single) return current.trim() === item ? '' : item
  const parts = splitValues(current)
  return parts.includes(item) ? parts.filter((p) => p !== item).join('、') : [...parts, item].join('、')
}

export function isChipOn(current: string, item: string, single = false): boolean {
  return single ? current.trim() === item : splitValues(current).includes(item)
}

function activeSections(sectionIds: readonly string[]): ProfileSection[] {
  const set = new Set(sectionIds)
  return PROFILE_SECTIONS.filter((s) => set.has(s.id))
}

/** 单字段的栏目（背景、能力等）直接写成一项，不再套一层 */
function isSingle(section: ProfileSection): boolean {
  return section.fields.length === 1
}

function value(values: ProfileValues, key: string): string {
  return (values[key] ?? '').trim()
}

// —— YAML ——

const YAML_PLAIN = /^[^\s\-?:,[\]{}#&*!|>'"%@`][^#]*$/

function yamlScalar(text: string): string {
  if (!text) return ''
  if (YAML_PLAIN.test(text) && !/:\s/.test(text) && !text.endsWith(':') && !/^(true|false|null|~|yes|no|on|off|[-+]?\d[\d._]*)$/i.test(text)) return text
  return JSON.stringify(text)
}

function yamlField(key: string, field: ProfileField, text: string, indent: string): string[] {
  if (field.list) {
    const items = splitValues(text)
    return [`${indent}${key}:`, ...(items.length ? items.map((v) => `${indent}  - ${yamlScalar(v)}`) : [`${indent}  - `])]
  }
  if (text.includes('\n')) return [`${indent}${key}: |`, ...text.split('\n').map((line) => `${indent}  ${line}`)]
  return [`${indent}${key}: ${yamlScalar(text)}`]
}

function renderYaml(sections: ProfileSection[], values: ProfileValues): string {
  const lines = ['{{char}}:']
  for (const section of sections) {
    if (section.id === 'basic') {
      for (const f of section.fields) lines.push(...yamlField(f.key, f, value(values, f.key), '  '))
    } else if (isSingle(section)) {
      const f = section.fields[0]
      lines.push(...yamlField(section.key, f, value(values, f.key), '  '))
    } else {
      lines.push(`  ${section.key}:`)
      for (const f of section.fields) lines.push(...yamlField(f.key, f, value(values, f.key), '    '))
    }
  }
  return `${lines.join('\n')}\n`
}

// —— XML、纯文本 ——

function labelLine(field: ProfileField, text: string): string {
  return text.includes('\n') ? `${field.label}：\n${text}` : `${field.label}：${text}`
}

function renderXml(sections: ProfileSection[], values: ProfileValues): string {
  const lines = ['<{{char}}>']
  for (const section of sections) {
    lines.push(`<${section.key}>`)
    if (isSingle(section)) {
      const text = value(values, section.fields[0].key)
      if (text) lines.push(text)
    } else {
      for (const f of section.fields) lines.push(labelLine(f, value(values, f.key)))
    }
    lines.push(`</${section.key}>`)
  }
  lines.push('</{{char}}>')
  return `${lines.join('\n')}\n`
}

function renderPlain(sections: ProfileSection[], values: ProfileValues): string {
  const blocks = sections.map((section) => {
    const body = isSingle(section) ? value(values, section.fields[0].key) : section.fields.map((f) => labelLine(f, value(values, f.key))).join('\n')
    return `【${section.label}】\n${body}`
  })
  return `${blocks.join('\n\n')}\n`
}

// —— W++ ——

function wppKey(key: string): string {
  return key
    .split('_')
    .filter((p) => p && !p.includes('{{'))
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('_')
}

function wppValue(field: ProfileField, text: string): string {
  const items = field.multiline ? [text.replace(/\s*\n\s*/g, '；')] : splitValues(text)
  const quoted = (items.length ? items : ['']).map((v) => `"${v.replace(/"/g, "'")}"`)
  return quoted.join(' + ')
}

function renderWpp(sections: ProfileSection[], values: ProfileValues): string {
  const lines = ['[character("{{char}}")', '{']
  for (const section of sections) {
    for (const f of section.fields) {
      const key = section.id === 'relationship' ? `${wppKey(f.key)}_with_user` : wppKey(f.key)
      lines.push(`${key}(${wppValue(f, value(values, f.key))})`)
    }
  }
  lines.push('}]')
  return `${lines.join('\n')}\n`
}

/** 按写法生成描述；没勾选任何栏目时返回空字符串 */
export function renderProfile(format: ProfileFormat, sectionIds: readonly string[], values: ProfileValues): string {
  const sections = activeSections(sectionIds)
  if (sections.length === 0) return ''
  switch (format) {
    case 'yaml':
      return renderYaml(sections, values)
    case 'xml':
      return renderXml(sections, values)
    case 'wpp':
      return renderWpp(sections, values)
    default:
      return renderPlain(sections, values)
  }
}

/** 已填的内容，按“栏目 · 字段：值”列出，给 AI 当必须遵守的设定；都没填返回空字符串 */
export function profileSummary(sectionIds: readonly string[], values: ProfileValues): string {
  const lines: string[] = []
  for (const section of activeSections(sectionIds)) {
    for (const f of section.fields) {
      const text = value(values, f.key)
      if (!text) continue
      const label = isSingle(section) ? section.label : `${section.label} · ${f.label}`
      lines.push(text.includes('\n') ? `${label}：\n${text}` : `${label}：${text}`)
    }
  }
  return lines.join('\n')
}

/** 已勾选栏目里填了几个字段（姓名不算） */
export function filledCount(sectionIds: readonly string[], values: ProfileValues): number {
  return activeSections(sectionIds)
    .flatMap((s) => s.fields)
    .filter((f) => f.key !== 'name' && value(values, f.key)).length
}
