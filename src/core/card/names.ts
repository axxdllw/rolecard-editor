/**
 * 随机起名：按风格（现代、古风、日式、西幻）和性别从词库里组合名字，
 * 并避开 AI 写故事时特别爱用、已经烂大街的名字（顾景琛、林晚、Elara 之类）。
 * 词库是自己整理的常见用字和名字，不追求全，够起个头就行。
 */

export type NameStyle = 'modern' | 'ancient' | 'japanese' | 'western' | 'western-zh'
export type NameGender = 'female' | 'male' | 'any'

export const NAME_STYLES: Array<{ value: NameStyle; label: string }> = [
  { value: 'modern', label: '现代' },
  { value: 'ancient', label: '古风' },
  { value: 'japanese', label: '日式' },
  { value: 'western', label: '西幻' },
  { value: 'western-zh', label: '西幻（中文）' },
]

export const NAME_GENDERS: Array<{ value: NameGender; label: string }> = [
  { value: 'female', label: '女' },
  { value: 'male', label: '男' },
  { value: 'any', label: '随机' },
]

interface NameTable {
  surnames: string[]
  female: string[]
  male: string[]
  /** 名在前（西式） */
  givenFirst?: boolean
  separator?: string
}

const words = (text: string) => text.trim().split(/\s+/)

const TABLES: Record<NameStyle, NameTable> = {
  modern: {
    surnames: words(`
      王 李 张 刘 陈 杨 黄 赵 吴 周 徐 孙 马 朱 胡 郭 何 高 林 罗 郑 梁 谢 宋 唐 许 韩 冯 邓 曹
      彭 曾 田 董 潘 袁 蔡 蒋 余 于 杜 叶 程 魏 吕 丁 任 卢 姚 钟 姜 崔 谭 范 汪 廖 石 金 贾 夏
      方 白 邹 孟 熊 秦 邱 尹 薛 段 雷 侯 龙 史 陶 黎 贺 毛 郝 龚 邵 万 钱 严 武 戴 莫 孔 向 汤`),
    female: words(`
      安然 晓彤 雨桐 可欣 佳怡 静怡 诗琪 欣然 一诺 乐瑶 梦洁 思雨 晓雯 心怡 婉婷 雪莹 舒涵 小满
      知夏 初晴 书瑶 悦宁 嘉禾 芳菲 秋月 美琳 丹妮 晓燕 佩玲 慧敏 文静 雅雯 春燕 丽华 若兰 彩云
      琳 婧 菲 洁 蕾 颖 楠 薇 茜 萌`),
    male: words(`
      浩然 子豪 宇轩 俊杰 博文 志强 建国 海涛 明哲 嘉树 一凡 天佑 宏宇 振华 立军 晓东 文博 鹏飞
      家豪 致远 卓然 弘毅 承泽 正阳 子健 国栋 少华 永康 德明 启航 冠宇 泽宇 建业 光明
      伟 涛 磊 斌 凯 杰 勇 刚 毅 昊 鑫 锋 坤 帆`),
  },
  ancient: {
    surnames: words(`
      慕容 上官 欧阳 司马 南宫 东方 诸葛 独孤 令狐 宇文 长孙 公孙 皇甫 端木 尉迟 司徒 夏侯 闻人 钟离 百里
      萧 谢 裴 崔 卢 温 秦 楚 韩 叶 白 柳 云 薛 霍 卫 晏 骆 宁 应 祁 宋 燕 孟 杜 姬 殷 阮 岳 庄`),
    female: words(`
      婉卿 昭华 疏影 映雪 采薇 青黛 灵犀 月见 宛如 静姝 如玉 云裳 芷兰 惜春 拂衣 锦书 南枝 秋水
      落英 素素 寒烟 碧落 晚照 绛珠 红药 柔嘉 令仪 端容 淑慎 明月 小蛮 阿蘅 杳杳 蘅芜`),
    male: words(`
      长风 云舟 景行 明川 承影 修远 君迁 鹤年 青崖 千山 松年 远之 慎行 怀远 临渊 知节 守拙 怀安
      清和 季川 少卿 子渊 文渊 敬亭 无咎 不疑 允之 景和 昀 衡 骁 钧 策 恪 峤 珣`),
  },
  japanese: {
    surnames: words(`
      佐藤 铃木 高桥 田中 渡边 伊藤 山本 中村 小林 加藤 吉田 山田 佐佐木 松本 井上 木村 清水 山口 池田 桥本
      阿部 石川 前田 藤原 冈田 长谷川 白石 椎名 雪村 早乙女 神崎 风间 月岛 星野 樱井 水濑 黑泽 柊 七濑 久远`),
    female: words(`
      葵 结衣 阳菜 凛 美咲 樱 遥 小百合 爱理 真由 绫音 雫 枫 纱织 春香 由纪 优子 千夏 柚子 萌
      栞 光 杏 莉子 奈绪 美月 里奈 夏希 朱音 琴音`),
    male: words(`
      翔太 莲 大和 拓海 悠真 阳斗 苍 凉介 健太 直人 秀一 和也 隼人 恭平 浩二 雄一 晴 湊 诚 亮
      修 刚 圭介 慎吾 司 昴 一辉 优斗 奏太 新`),
  },
  western: {
    givenFirst: true,
    separator: ' ',
    surnames: words(`
      Ashford Blackwood Carter Crane Delacroix Everhart Fairchild Grey Hale Hawthorne Holloway Kingsley
      Lancaster Lockwood Marlowe Mercer Montgomery Northwood Pembroke Quinn Ravenscroft Rosewood Sinclair
      Sterling Whitmore Winters Wren Ashworth Callahan Durand Fenwick Harrow Langley Moreau Ellsworth`),
    female: words(`
      Alice Clara Elena Evelyn Grace Iris Ivy Julia Lena Lily Mia Nora Olivia Rose Sophia Vera Violet
      Willow Hazel Adeline Beatrice Cecilia Daphne Eleanor Fiona Helena Isolde Lorelei Maren Ophelia
      Rosalind Margot Juniper Delphine`),
    male: words(`
      Adrian Alaric Arthur Cedric Cyrus Damian Edmund Felix Gideon Henry Julian Leon Magnus Nathaniel
      Oliver Orion Owen Roland Theodore Tristan Victor Wesley Rowan Caspian Dorian Everett Ambrose Basil
      Conrad Emeric Hugo Percival`),
  },
  'western-zh': {
    givenFirst: true,
    separator: '·',
    surnames: words(`
      阿什福德 布莱克伍德 卡特 克莱恩 德拉克洛瓦 埃弗哈特 费尔柴尔德 格雷 黑尔 霍索恩 霍洛威 金斯利 兰开斯特
      洛克伍德 马洛 默瑟 蒙哥马利 诺斯伍德 彭布罗克 奎因 雷文克罗夫特 罗斯伍德 辛克莱 斯特林 惠特莫尔
      温特斯 雷恩 阿什沃斯 卡拉汉 杜兰德 芬威克 哈罗 兰利 莫罗 埃尔斯沃思`),
    female: words(`
      艾丽丝 克拉拉 埃莲娜 伊芙琳 格蕾丝 艾瑞丝 艾薇 茱莉亚 莉娜 莉莉 米娅 诺拉 奥莉维亚 罗丝 索菲亚
      薇拉 维奥莱特 海泽尔 阿德琳 比阿特丽斯 塞西莉亚 达芙妮 埃莉诺 菲奥娜 海伦娜 伊索尔德 罗蕾莱 玛伦
      奥菲莉亚 罗莎琳德 玛戈 朱妮帕 德尔菲娜`),
    male: words(`
      阿德里安 阿拉里克 亚瑟 塞德里克 赛勒斯 达米安 埃德蒙 菲利克斯 基甸 亨利 朱利安 莱昂 马格努斯 纳撒尼尔
      奥利弗 奥利安 欧文 罗兰 西奥多 特里斯坦 维克多 韦斯利 罗文 卡斯帕 多利安 埃弗里特 安布罗斯 巴兹尔
      康拉德 埃默里克 雨果 珀西瓦尔`),
  },
}

/**
 * AI 写故事时特别爱用的名字：整名命中，或中文名的“名”命中，或西式名里有一段命中。
 * 只用来提醒和随机时避开，不拦着用户自己用。
 */
const CLICHE_FULL = new Set(
  words(`
    顾景琛 陆景深 沈墨寒 顾北辰 陆北辰 傅司寒 霍霆琛 傅景深 顾言之 陆沉 江辞 沈砚 谢砚之 裴宴 顾晏 陆宴 江屿 周砚
    林晚 苏晚 沈清 苏念 林夕 温念 江晚 许念 顾念 宋知意 沈知意 林知夏 苏清欢 叶知秋 姜宁 温言 许诺`),
)
const CLICHE_GIVEN = new Set(words('景琛 北辰 墨寒 司寒 霆琛 景深 言之 砚之 知意 晚晴 清欢 晚吟 念念'))
const CLICHE_WESTERN = new Set(
  words(`
    Elara Lyra Kael Aria Seraphina Thorne Vance Voss Elias Silas Kaelen Aurelia Zara Nyx
    艾拉拉 莱拉 凯尔 艾莉亚 塞拉菲娜 索恩 万斯 沃斯 伊莱亚斯 塞拉斯 奥蕾莉亚 妮克丝`),
)

/** 名字是不是 AI 常用的烂大街名字 */
export function isClicheName(name: string): boolean {
  const text = name.trim()
  if (!text) return false
  if (CLICHE_FULL.has(text)) return true
  if (text.split(/[\s·・.]+/).some((part) => CLICHE_WESTERN.has(part))) return true
  // 中文名：去掉一两个字的姓，看名是不是常见套路
  if (/^[一-龥]{2,4}$/.test(text)) {
    return CLICHE_GIVEN.has(text.slice(1)) || (text.length === 4 && CLICHE_GIVEN.has(text.slice(2)))
  }
  return false
}

function pick<T>(list: readonly T[], random: () => number): T {
  return list[Math.floor(random() * list.length) % list.length]
}

/** 随机起一个名字；会避开烂大街的名字和 avoid（比如当前已经填的名字） */
export function randomName(style: NameStyle, gender: NameGender, { random = Math.random, avoid }: { random?: () => number; avoid?: string } = {}): string {
  const table = TABLES[style]
  let name = ''
  for (let i = 0; i < 30; i++) {
    const g = gender === 'any' ? (random() < 0.5 ? 'female' : 'male') : gender
    const given = pick(table[g], random)
    const surname = pick(table.surnames, random)
    name = table.givenFirst ? `${given}${table.separator ?? ' '}${surname}` : `${surname}${table.separator ?? ''}${given}`
    if (!isClicheName(name) && name !== avoid) return name
  }
  return name
}

/** 测试用：词库里所有名字片段 */
export function nameTable(style: NameStyle): Readonly<NameTable> {
  return TABLES[style]
}
