import type { CorrectionCategory } from '@shared/b7C01'

/** Pure display helpers that format text in the Renderer without mutating persisted records. */

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/

export function stripYamlFrontmatter(markdown: string): string {
  if (!markdown.startsWith('---')) return markdown
  return markdown.replace(FRONTMATTER_RE, '').trimStart()
}

export interface ParsedCorrectionPrompt {
  category: string | null
  userCorrection: string
}

const CORRECTION_PREFIX = 'The user explicitly corrected the previous understanding'

export function parseCorrectionPrompt(text: string): ParsedCorrectionPrompt | null {
  const trimmed = text.trim()
  if (!trimmed.startsWith(CORRECTION_PREFIX)) return null

  const categoryMatch = /^The user explicitly corrected the previous understanding\s*\(([^)]+)\)/i.exec(trimmed)
  const category = categoryMatch?.[1]?.trim() ?? null

  const userCorrectionMatch = /User correction:\s*([\s\S]*)$/i.exec(trimmed)
  const userCorrection = (userCorrectionMatch?.[1] ?? '').trim()

  return {
    category,
    userCorrection
  }
}

export const CORRECTION_CATEGORY_LABELS: Readonly<Record<CorrectionCategory, { readonly en: string; readonly zh: string }>> = {
  misunderstanding: { en: 'Misunderstanding', zh: 'Agent 理解错了' },
  'goal-mismatch': { en: 'Goal mismatch', zh: '目标不是我想要的' },
  'missing-requirement': { en: 'Missing requirement', zh: '缺少某项要求' },
  'outcome-change': { en: 'Outcome change', zh: '修改预期结果' }
}

export function formatCorrectionCategoryBadge(category: string | null, zh: boolean): string | null {
  if (!category) return null
  const entry = CORRECTION_CATEGORY_LABELS[category as CorrectionCategory]
  if (!entry) return category
  return zh ? entry.zh : entry.en
}

export function formatSearchItemTitle(rawTitle: string, kind: 'task' | 'chat', zh: boolean): string {
  const parsed = parseCorrectionPrompt(rawTitle)
  if (parsed) {
    const cat = formatCorrectionCategoryBadge(parsed.category, zh)
    const detail = parsed.userCorrection.replace(/\s+/g, ' ').trim()
    if (zh) {
      if (cat && detail) return `修订方案（${cat}）· ${detail}`
      if (detail) return `修订方案 · ${detail}`
      return cat ? `修订方案（${cat}）` : '修订方案请求'
    }
    if (cat && detail) return `Proposal revision (${cat}) · ${detail}`
    if (detail) return `Proposal revision · ${detail}`
    return cat ? `Proposal revision (${cat})` : 'Proposal revision request'
  }
  return rawTitle.replace(/\s+/g, ' ').trim() || (kind === 'task' ? (zh ? '未命名任务' : 'Untitled task') : (zh ? '未命名对话' : 'Untitled chat'))
}

export function formatRelativeDisplayPath(fullPath: string, rootPath?: string | null): string {
  if (!fullPath) return ''
  const normFull = fullPath.replace(/\\/g, '/')
  if (rootPath) {
    const normRoot = rootPath.replace(/\\/g, '/').replace(/\/$/, '')
    if (normFull.startsWith(normRoot + '/')) {
      return normFull.slice(normRoot.length + 1)
    }
  }
  const parts = normFull.split('/').filter(Boolean)
  if (parts.length <= 2) return fullPath
  return parts.slice(-2).join('/')
}
