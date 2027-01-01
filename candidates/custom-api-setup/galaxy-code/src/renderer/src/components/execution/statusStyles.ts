import type { StatusTone } from '../../execution/viewModels'

export function toneTextClass(tone: StatusTone): string {
  switch (tone) {
    case 'ok':
      return 'text-ok'
    case 'warn':
      return 'text-warn'
    case 'danger':
      return 'text-danger'
    case 'active':
      return 'text-link'
    case 'neutral':
      return 'text-subtle'
  }
}

export function toneDotClass(tone: StatusTone): string {
  switch (tone) {
    case 'ok':
      return 'bg-ok'
    case 'warn':
      return 'bg-warn'
    case 'danger':
      return 'bg-danger'
    case 'active':
      return 'bg-link'
    case 'neutral':
      return 'bg-subtle'
  }
}

export function isAbnormalTone(tone: StatusTone): boolean {
  return tone === 'warn' || tone === 'danger'
}

export function statusInlineClass(tone: StatusTone): string {
  if (isAbnormalTone(tone)) {
    return `rounded border px-1.5 py-0 text-[10.5px] font-medium ${toneBadgeClass(tone)}`
  }
  return toneTextClass(tone)
}

export function toneBadgeClass(tone: StatusTone): string {
  switch (tone) {
    case 'ok':
      return 'border-ok/30 bg-ok/8 text-ok'
    case 'warn':
      return 'border-warn/30 bg-warn/8 text-warn'
    case 'danger':
      return 'border-danger/30 bg-danger/8 text-danger'
    case 'active':
      return 'border-link/30 bg-link/8 text-link'
    case 'neutral':
      return 'border-line bg-hover text-muted'
  }
}

export function formatUtcShort(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
}
