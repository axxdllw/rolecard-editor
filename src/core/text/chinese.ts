/**
 * 简繁转换（OpenCC 词典，opencc-js）。词典比较大（简→繁约 1MB），用到时才加载，
 * 简→繁和繁→简分开加载，只转一个方向时不用下载另一份。
 */
import type { TextConverter } from '../search/convert'

export type ChineseDirection = 's2tw' | 's2twp' | 's2hk' | 'tw2s' | 'hk2s'

export const CHINESE_DIRECTIONS: Array<{ value: ChineseDirection; label: string; hint: string }> = [
  { value: 's2tw', label: '简体 → 繁体（台湾正体）', hint: '只转字形，用词不变' },
  { value: 's2twp', label: '简体 → 繁体（台湾，含惯用词）', hint: '同时换成台湾常用说法，如 软件→軟體、内存→記憶體' },
  { value: 's2hk', label: '简体 → 繁体（香港）', hint: '香港繁体字形' },
  { value: 'tw2s', label: '繁体（台湾）→ 简体', hint: '同时换回大陆说法，如 軟體→软件' },
  { value: 'hk2s', label: '繁体（香港）→ 简体', hint: '香港繁体转简体' },
]

const S2T: Partial<Record<ChineseDirection, string>> = { s2tw: 'tw', s2twp: 'twp', s2hk: 'hk' }
const T2S: Partial<Record<ChineseDirection, string>> = { tw2s: 'twp', hk2s: 'hk' }

export async function loadChineseConverter(direction: ChineseDirection): Promise<TextConverter> {
  const to = S2T[direction]
  if (to) {
    const { Converter } = await import('opencc-js/cn2t')
    return Converter({ from: 'cn', to })
  }
  const { Converter } = await import('opencc-js/t2cn')
  return Converter({ from: T2S[direction] ?? 't', to: 'cn' })
}
