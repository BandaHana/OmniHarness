import { KeyRound } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { ToolItem } from '@shared/types'
import { useT } from '../lib/i18n'
import { useStore } from '../store'
import { Button, TextInput } from './ui'

/**
 * Replaces the message box while the agent waits for the user to sign in or to solve a CAPTCHA, which comes with its
 * picture. What is typed goes to the page.
 */
export function LoginPrompt({ chatId, item }: { chatId: string; item: ToolItem }): ReactNode {
  const t = useT()
  const login = item.meta!.login!
  const [values, setValues] = useState<string[]>(() => login.fields.map(() => ''))
  const sending = useRef(false)
  const notify = useStore((s) => s.notify)

  const respond = async (answer: string[] | null): Promise<void> => {
    if (sending.current) return
    sending.current = true
    try {
      await window.galaxy.chats.login(chatId, item.id, answer)
      setValues(login.fields.map(() => ''))
    } catch {
      sending.current = false
      notify(t('Could not send the sign-in', '无法提交登录信息'), 'error')
    }
  }

  return (
    <form
      aria-label={login.image ? t('CAPTCHA request', '验证码请求') : t('Sign-in request', '登录请求')}
      className="composer-swap min-w-0 rounded-2xl bg-elev px-4 py-3.5 shadow-composer"
      onSubmit={(event) => { event.preventDefault(); void respond(values) }}
      onKeyDown={(event) => { if (event.key === 'Escape') void respond(null) }}
    >
      <div className="flex items-start gap-2.5">
        <KeyRound size={17} className="mt-0.5 shrink-0 text-muted" />
        <div className="min-w-0 flex-1">
          <div className="break-words text-[13.5px] font-medium text-fg">{login.question ?? (login.image ? t('Solve the CAPTCHA', '请输入验证码') : t('Sign in', '请登录'))}</div>
          {/* The agent words the question; the app always says which site gets the answer. */}
          <div className="mt-0.5 break-all text-[12px] text-fg">{login.origin}</div>
          <p className="mt-1 text-[12px] leading-snug text-muted">{login.image ? t('Your answer is entered into this page in the built-in browser. Never type a password here.', '你输入的内容会填入内置浏览器的此页面，请勿在此输入密码。') : t('What you type goes to this page in the built-in browser. The agent cannot see it.', '你输入的内容将直接提交给内置浏览器的此页面，Agent 无法查看。')}</p>
        </div>
      </div>
      {login.image && <img src={login.image} alt={t('CAPTCHA', '验证码')} draggable={false} className="mt-3 max-h-60 max-w-full rounded-md border border-line bg-white object-contain" />}
      <div className="mt-3 space-y-2">
        {login.fields.map((field, index) => (
          <label key={index} className="block">
            <span className="mb-1 block text-[11.5px] text-muted">{field.label}</span>
            <TextInput
              type={field.type}
              autoFocus={index === 0}
              required
              value={values[index]}
              onChange={(event) => setValues((current) => current.map((value, at) => (at === index ? event.target.value : value)))}
            />
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5">
        <Button size="sm" type="button" onClick={() => void respond(null)}>{t('Cancel', '取消')}</Button>
        <Button size="sm" variant="primary" type="submit">{login.image ? t('Submit', '提交') : t('Sign in', '登录')}</Button>
      </div>
    </form>
  )
}
