import { ChevronDown } from 'lucide-react'
import { useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { availableSubscriptions } from '@shared/catalog'
import { useT } from '../lib/i18n'
import { cn } from '../lib/utils'
import { AgentScope, useActiveChat, useChatId, useRunConfig, useStore } from '../store'
import { SUBSCRIPTION_LABELS } from './ModelPicker'
import { SubscriptionIcon } from './SubscriptionIcon'
import { MenuItem, MenuSeparator, Popover, Spinner, type Placement } from './ui'

/** Picks the Runtime / harness. Opens upward in centered Welcome composer so it never covers banners below. */
export function SubscriptionPicker({ plain = false, placement = 'bottom-start' }: { plain?: boolean; placement?: Placement }): ReactNode {
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const { subscription } = useRunConfig()
  const chat = useActiveChat()
  const settings = useStore((s) => s.settings)
  const statuses = useStore((s) => s.accountStatuses)
  const loading = useStore((s) => s.accountsLoading)
  const models = useStore((s) => s.models)
  const pickSubscription = useStore((s) => s.pickSubscription)
  const chatId = useChatId()
  const refresh = useStore((s) => s.refreshAccounts)
  const agentId = useContext(AgentScope)
  const pickAgentSubscription = useStore((s) => s.pickAgentSubscription)
  const t = useT()
  const subscriptions = availableSubscriptions(settings, statuses).filter((entry) => !agentId || entry === 'Default' || entry === 'Codex')
  const busy = !agentId && (chat?.status === 'running' || chat?.status === 'awaiting')
  const close = useCallback(() => setOpen(false), [])
  const label = subscription === 'Default'
    ? t('Galaxy Native', 'Galaxy Native')
    : subscription
      ? (SUBSCRIPTION_LABELS[subscription] ?? subscription)
      : t('Runtime', '运行环境')
  const capabilityTag = subscription === 'Default'
    ? 'Managed'
    : subscription && /opencode/i.test(subscription)
      ? 'Restricted'
      : null

  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-label={t('Subscription', '运行环境')}
        aria-haspopup="menu"
        aria-expanded={open}
        title={busy ? t('Switch runtimes once this turn ends', '当前回合结束后可切换 Runtime') : t('Choose a Runtime', '选择 Runtime 运行环境')}
        disabled={busy}
        onClick={() => {
          setOpen(!open)
          if (!open) void refresh()
        }}
        className={cn(
          'flex min-w-0 max-w-[240px] shrink-0 cursor-pointer items-center gap-1.5 text-[12.5px]',
          plain ? 'h-6 rounded-md px-1.5' : 'h-7 rounded-full border border-line-strong bg-elev px-2.5',
          'text-fg transition-colors hover:bg-hover disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60',
          open && 'bg-active text-fg'
        )}
      >
        <SubscriptionIcon subscription={subscription} />
        <span className="truncate font-medium">{label}</span>
        {capabilityTag && !plain && (
          <span
            className={cn(
              'shrink-0 rounded-full border px-1.5 py-0 text-[10px] font-medium leading-[15px]',
              capabilityTag === 'Restricted'
                ? 'border-warn/30 bg-warn/10 text-warn'
                : 'border-link/30 bg-link/10 text-link'
            )}
          >
            {capabilityTag === 'Restricted' ? t('Restricted', '受限') : t('Managed', '托管')}
          </span>
        )}
        <ChevronDown size={12} className={cn('picker-chevron shrink-0 opacity-60', open && 'rotate-180')} />
      </button>
      <Popover open={open} onClose={close} anchor={anchor} placement={placement} className="w-[264px] p-1">
        <div className="flex h-7 items-center justify-between px-2 text-[11px] font-medium text-subtle">
          <span className={cn(loading && 'shimmer')}>{t('Runtime', 'Runtime 运行环境')}</span>
          {loading && <Spinner size={11} />}
        </div>
        <div role="menu" aria-label={t('Subscriptions', '运行环境列表')}>
          {subscriptions.map((entry) => {
            const local = entry === 'Default'
            const hasModels = models.some((model) => model.enabled && model.subscription === entry)
            const itemLabel = entry === 'Default' ? t('Galaxy Native (Managed)', 'Galaxy Native（托管）') : (SUBSCRIPTION_LABELS[entry] ?? entry)
            return (
              <div key={entry}>
                {!local && entry === subscriptions[1] && <MenuSeparator />}
                <MenuItem
                  icon={<SubscriptionIcon subscription={entry} />}
                  label={itemLabel}
                  selected={entry === subscription}
                  disabled={!hasModels}
                  onClick={() => {
                    if (agentId && chatId) pickAgentSubscription(chatId, agentId, entry)
                    else pickSubscription(entry, chatId)
                    close()
                  }}
                />
              </div>
            )
          })}
        </div>
        {!loading && subscriptions.length === 1 && (
          <div className="border-t border-line px-2 pb-1.5 pt-2 text-[11.5px] leading-snug text-subtle">
            {t('Signed-in AI accounts and ACP agents appear here.', '已登录的 AI 账号与 ACP Runtime 将显示在此处。')}
          </div>
        )}
      </Popover>
    </>
  )
}
