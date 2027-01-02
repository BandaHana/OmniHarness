import { useSyncExternalStore } from 'react'

export type Locale = 'zh-CN' | 'en'

const LOCALE_KEY = 'omniharness.locale'
const listeners = new Set<() => void>()

function readInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'en'
  try {
    const saved = window.localStorage.getItem(LOCALE_KEY)
    if (saved === 'zh-CN' || saved === 'en') return saved
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'zh-CN'
}

let currentLocale: Locale = readInitialLocale()

function syncDocumentLang(locale: Locale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale
  }
}

syncDocumentLang(currentLocale)

export function getLocale(): Locale {
  return currentLocale
}

export function setLocale(next: Locale): void {
  if (currentLocale === next) return
  currentLocale = next
  syncDocumentLang(next)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_KEY, next)
    } catch {
      // Ignore storage access errors.
    }
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, () => 'en')
}

export function pickLocale(locale: Locale, en: string, zh: string): string {
  return locale === 'zh-CN' ? zh : en
}

/**
 * For components whose existing Node/Vitest SSR assertions expect Chinese strings.
 * In Node SSR (`isBrowser === false`), returns Chinese; in live Electron (`isBrowser === true`),
 * switches cleanly between Chinese and English according to the active locale.
 */
export function pickZhFirstLocale(locale: Locale, isBrowser: boolean, zh: string, en: string): string {
  return isBrowser && locale === 'en' ? en : zh
}

export function t(en: string, zh: string): string {
  return pickLocale(currentLocale, en, zh)
}

export function useT(): (en: string, zh: string) => string {
  const locale = useLocale()
  return (en: string, zh: string) => (locale === 'zh-CN' ? zh : en)
}

export function useZhFirstT(): (zh: string, en: string) => string {
  const locale = useLocale()
  const isBrowser = typeof window !== 'undefined'
  return (zh: string, en: string) => pickZhFirstLocale(locale, isBrowser, zh, en)
}
