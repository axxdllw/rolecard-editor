/**
 * 把 HTTP 错误和网络错误转成用户看得懂的 AiError。
 */
import { aiRuntime } from './http'
import { AiError, type AiErrorKind } from './types'

const DETAIL_LIMIT = 500

/** 从错误响应体里取出说明文字（各家格式不同：{error:{message}}、{error:"..."}、{message}） */
export function extractErrorMessage(body: string): string {
  const text = body.trim()
  if (!text) return ''
  try {
    const json = JSON.parse(text) as unknown
    const pick = (v: unknown): string => {
      if (typeof v === 'string') return v
      if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>
        return pick(o.message) || pick(o.error) || pick(o.msg) || pick(o.detail)
      }
      return ''
    }
    const picked = Array.isArray(json) ? pick(json[0]) : pick(json)
    if (picked) return picked.slice(0, DETAIL_LIMIT)
  } catch {
    // 不是 JSON，直接用原文
  }
  return text.slice(0, DETAIL_LIMIT)
}

export function httpError(status: number, body: string): AiError {
  const detail = extractErrorMessage(body)
  const suffix = detail ? `（${detail}）` : ''
  let kind: AiErrorKind = 'unknown'
  let message = `接口返回错误 ${status}`
  if (status === 401 || status === 403) {
    kind = 'auth'
    message = 'API key 无效或没有权限'
  } else if (status === 404) {
    kind = 'not_found'
    message = '找不到接口：检查接口地址和模型名'
  } else if (status === 429) {
    kind = 'rate_limit'
    message = '请求太频繁或额度用完了，稍后再试'
  } else if (status === 400 || status === 422) {
    kind = 'bad_request'
    message = '接口不接受这个请求（可能是模型名不对，或参数不被支持）'
  } else if (status >= 500) {
    kind = 'server'
    message = `接口服务出错（${status}），稍后再试`
  }
  return new AiError(kind, `${message}${suffix}`, { status, detail })
}

/** 读 JSON 响应。地址填错时中转站常返回一个网页（状态码仍是 200），要和连不上区分开 */
export async function readJson(response: Response, hint = '检查接口地址'): Promise<unknown> {
  const text = await response.text()
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new AiError('bad_output', `接口返回的不是 JSON（可能是网页）：${hint}`, {
      status: response.status,
      detail: text.trim().slice(0, DETAIL_LIMIT),
    })
  }
}

const LOOPBACK_HOST = /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/

/** https 网页访问 http:// 接口会被浏览器当成混合内容拦截，本机地址除外 */
function isMixedContent(url: string): boolean {
  if (aiRuntime() !== 'https-web') return false
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'http:' && !LOOPBACK_HOST.test(hostname)
  } catch {
    return false
  }
}

function networkMessage(url: string, detail: string): string {
  // 浏览器不会说明失败原因（只有 Failed to fetch），原生请求的原因才值得显示
  if (aiRuntime() === 'native') return `连不上接口：检查接口地址（包括端口）和网络${detail ? `（${detail}）` : ''}`
  if (isMixedContent(url)) {
    return '连不上接口：当前网页是 https 的，浏览器一般会拦截 http:// 开头的接口；换成 https:// 地址，或改用桌面版'
  }
  return '连不上接口：检查接口地址和网络；也可能是这个接口不允许浏览器直接访问（跨域），可以改用桌面版，或换一个支持跨域的地址或中转'
}

/** fetch 抛出的异常：取消、跨域或网络问题；url 是请求的接口地址 */
export function networkError(error: unknown, url: string): AiError {
  if (error instanceof AiError) return error
  if (isAbortError(error)) return new AiError('aborted', '已取消')
  // Anthropic SDK 会包一层 Connection error，真正的原因在 cause 里
  const source = error instanceof Error && error.cause instanceof Error ? error.cause : error
  const detail = (source instanceof Error ? source.message : String(source)).slice(0, DETAIL_LIMIT)
  return new AiError('network', networkMessage(url, detail), { detail })
}

export function isAbortError(error: unknown): boolean {
  return (error instanceof Error || (typeof error === 'object' && error !== null)) && (error as { name?: string }).name === 'AbortError'
}
