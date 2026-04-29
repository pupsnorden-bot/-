import React, { useEffect, useMemo, useState } from 'react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import BottomNav from '../components/BottomNav.js';
import MessageBubble from '../components/MessageBubble.js';
import ThemeToggle from '../components/ThemeToggle.js';
import { useTelegram } from '../hooks/useTelegram.js';
import {
  createAlternativeCheckout,
  createSubscriptionInvoice,
  getChatHistory,
  getCheckoutStatus,
  getSubscriptionStatus,
  sendChatMessage,
  type ChatHistoryItem,
  type ChatLimits,
  type FrontendUserProfile,
  type SubscriptionStatusResponse,
  type SyncUserPayload,
} from '../lib/api.js';

interface StudentPageProps {
  userId: string;
  userName?: string;
  profile: FrontendUserProfile;
}

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'ai';
  timestamp: Date;
}

type StudentTab = 'chat' | 'history' | 'progress' | 'pro' | 'profile';

const QUICK_PROMPTS = [
  'Объясни мне квадратное уравнение',
  'Помоги решить задачу по физике',
  'Подготовь мини-план к тесту',
  'Проверь мой ход решения',
];

const navItems = [
  { id: 'chat', label: 'Чат', icon: '💬' },
  { id: 'history', label: 'История', icon: '🗂️' },
  { id: 'progress', label: 'Рост', icon: '📈' },
  { id: 'pro', label: 'Pro', icon: '👑' },
  { id: 'profile', label: 'Профиль', icon: '👤' },
] as const;

const formatExpiry = (value?: string | null): string => {
  if (!value) {
    return 'Не активирован';
  }

  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
};

const formatQuestionCounter = (limits: ChatLimits | null): string => {
  if (!limits) {
    return 'Загружаю лимиты...';
  }

  if (limits.weeklyLimit === null) {
    return 'Безлимитные вопросы';
  }

  return `Осталось ${limits.remainingThisWeek}/${limits.weeklyLimit} вопросов за неделю`;
};

const buildMessagesFromHistory = (
  history: ChatHistoryItem[],
  fallbackName?: string,
): Message[] => {
  if (!history.length) {
    return [
      {
        id: 'welcome',
        text: `Привет${fallbackName ? `, ${fallbackName}` : ''}! Я Nexus-Бро. Объясню тему простыми словами, помогу с домашкой и соберу понятный план, если где-то тяжело.`,
        sender: 'ai',
        timestamp: new Date(),
      },
    ];
  }

  return history.flatMap((item) => {
    const createdAt = new Date(item.createdAt);
    const result: Message[] = [
      {
        id: `${item.id}_user`,
        text: item.message,
        sender: 'user',
        timestamp: createdAt,
      },
    ];

    if (item.reply) {
      result.push({
        id: `${item.id}_ai`,
        text: item.reply,
        sender: 'ai',
        timestamp: createdAt,
      });
    }

    return result;
  });
};

const StudentPage: React.FC<StudentPageProps> = ({ userId, userName, profile }) => {
  const {
    viewportHeight,
    hapticImpact,
    hapticNotification,
    showAlert,
    user,
    themeMode,
    cycleThemeMode,
    openInvoice,
  } = useTelegram();
  const [activeTab, setActiveTab] = useState<StudentTab>('chat');
  const [messages, setMessages] = useState<Message[]>(
    buildMessagesFromHistory([], userName ?? profile.firstName ?? profile.username),
  );
  const [historyItems, setHistoryItems] = useState<ChatHistoryItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isBillingLoading, setIsBillingLoading] = useState(false);
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [currentProfile, setCurrentProfile] = useState(profile);
  const [subscription, setSubscription] = useState<SubscriptionStatusResponse | null>(null);
  const [limits, setLimits] = useState<ChatLimits | null>(null);
  const virtuosoRef = React.useRef<VirtuosoHandle>(null);

  const reloadHistory = React.useCallback(async () => {
    const history = await getChatHistory(userId);
    setHistoryItems(history.items);
    setLimits(history.limits);
    setMessages(buildMessagesFromHistory(history.items, userName ?? profile.firstName ?? profile.username));
  }, [profile.firstName, profile.username, userId, userName]);

  useEffect(() => {
    setCurrentProfile(profile);
  }, [profile]);

  useEffect(() => {
    if (!virtuosoRef.current) {
      return;
    }

    virtuosoRef.current.scrollToIndex({
      index: Math.max(messages.length - 1, 0),
      behavior: 'smooth',
    });
  }, [messages]);

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      try {
        setIsHistoryLoading(true);
        const [nextSubscription, history] = await Promise.all([
          getSubscriptionStatus(userId),
          getChatHistory(userId),
        ]);

        if (!isMounted) {
          return;
        }

        setSubscription(nextSubscription);
        setCurrentProfile(nextSubscription.user);
        setLimits(nextSubscription.limits);
        setHistoryItems(history.items);
        setMessages(buildMessagesFromHistory(history.items, userName ?? profile.firstName ?? profile.username));
      } catch (error) {
        if (!isMounted) {
          return;
        }

        const message =
          error instanceof Error ? error.message : 'Не удалось загрузить историю и подписку.';
        showAlert(message);
      } finally {
        if (isMounted) {
          setIsHistoryLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      isMounted = false;
    };
  }, [profile.firstName, profile.username, showAlert, userId, userName]);

  const telegramUserPayload: SyncUserPayload | undefined = user
    ? {
        telegramId: user.id,
        username: user.username,
        firstName: user.first_name,
        lastName: user.last_name,
      }
    : undefined;

  const stats = useMemo(
    () => [
      { label: 'Уровень', value: currentProfile.level },
      { label: 'XP', value: currentProfile.xp },
      { label: 'Коины', value: currentProfile.coins },
      { label: 'Стрик', value: currentProfile.streak },
    ],
    [currentProfile],
  );

  const pushPrompt = (prompt: string) => {
    setActiveTab('chat');
    setInputText(prompt);
    hapticImpact('light');
  };

  const refreshSubscription = async () => {
    const nextSubscription = await getSubscriptionStatus(userId);
    setSubscription(nextSubscription);
    setCurrentProfile(nextSubscription.user);
    setLimits(nextSubscription.limits);
  };

  const handleStarsUpgrade = async (planId: 'pro_month' | 'pro_quarter' | 'pro_year') => {
    try {
      setIsBillingLoading(true);
      hapticImpact('medium');
      const invoice = await createSubscriptionInvoice({ userId, planId });

      openInvoice(invoice.url, async (status) => {
        if (status === 'paid') {
          await refreshSubscription();
          hapticNotification('success');
          showAlert('Оплата прошла, Pro уже активируется.');
          return;
        }

        if (status === 'failed') {
          hapticNotification('error');
          showAlert('Платёж не прошёл. Попробуй ещё раз чуть позже.');
        }
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Не удалось открыть оплату Stars.';
      hapticNotification('error');
      showAlert(message);
    } finally {
      setIsBillingLoading(false);
    }
  };

  const handleAlternativeUpgrade = async (
    planId: 'pro_month' | 'pro_quarter' | 'pro_year',
    method: 'crypto' | 'bank_card' | 'sbp',
  ) => {
    try {
      setIsBillingLoading(true);
      hapticImpact('medium');
      const checkout = await createAlternativeCheckout({ userId, planId, method });
      window.open(checkout.url, '_blank', 'noopener,noreferrer');
      showAlert('Открыли страницу оплаты. После оплаты нажми "Проверить оплату" в истории платежей.');
      await refreshSubscription();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Не удалось открыть внешний платёж.';
      hapticNotification('error');
      showAlert(message);
    } finally {
      setIsBillingLoading(false);
    }
  };

  const handleCheckPayment = async (paymentId: string) => {
    try {
      const result = await getCheckoutStatus(paymentId);

      if (result.user) {
        setCurrentProfile(result.user);
      }

      await refreshSubscription();

      if (result.activated) {
        hapticNotification('success');
        showAlert('Оплата подтверждена, Pro активирован.');
        return;
      }

      if (result.status === 'failed') {
        hapticNotification('warning');
        showAlert('Платёж пока не подтверждён или был отменён.');
        return;
      }

      showAlert('Платёж ещё не завершён. Проверь чуть позже.');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Не удалось проверить статус платежа.';
      hapticNotification('error');
      showAlert(message);
    }
  };

  const handleSend = async () => {
    const trimmed = inputText.trim();

    if (!trimmed || isLoading) {
      return;
    }

    const userMessage: Message = {
      id: `${Date.now()}_user`,
      text: trimmed,
      sender: 'user',
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputText('');
    setIsLoading(true);
    hapticImpact('light');

    try {
      const response = await sendChatMessage({
        userId,
        message: trimmed,
        user: telegramUserPayload,
      });

      if (response.user) {
        setCurrentProfile(response.user);
      }

      if (response.limits) {
        setLimits(response.limits);
      }

      try {
        await reloadHistory();
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}_ai`,
            text: response.reply,
            sender: 'ai',
            timestamp: new Date(),
          },
        ]);
      }

      hapticNotification('success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось получить ответ от ИИ.';

      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}_error`,
          text:
            message.includes('10 вопросов')
              ? `${message} Во вкладке Pro можно снять лимит и получить безлимит.`
              : `Не удалось обработать запрос: ${message}`,
          sender: 'ai',
          timestamp: new Date(),
        },
      ]);

      if (message.includes('10 вопросов')) {
        setActiveTab('pro');
      }

      hapticNotification('error');
      showAlert(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMessageKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  const renderChatTab = () => (
    <section className="glass-card mt-4 flex min-h-0 flex-1 flex-col overflow-hidden p-0">
      <div className="flex items-center justify-between border-b border-white/45 px-4 py-3">
        <div>
          <div className="text-sm font-semibold text-[var(--app-foreground)]">Умный чат</div>
          <div className="text-xs text-[var(--app-muted)]">
            Пиши тему, условие задачи, свой вариант решения или просто место, где запутался.
          </div>
        </div>
        <div className="status-pill">{currentProfile.isPro ? 'Pro' : 'Free'}</div>
      </div>

      <div className="chat-limit-bar">
        <span>{formatQuestionCounter(limits)}</span>
        <strong>{currentProfile.isPro ? 'История: полная' : 'История: базовая'}</strong>
      </div>

      <div className="flex-1 overflow-hidden px-1 pb-2 pt-2">
        <Virtuoso
          ref={virtuosoRef}
          data={messages}
          itemContent={(_index, item) => (
            <MessageBubble
              key={item.id}
              message={item.text}
              sender={item.sender}
              timestamp={item.timestamp}
            />
          )}
          followOutput
        />
      </div>

      {isLoading && (
        <div className="flex items-center gap-3 px-4 pb-2">
          <div className="typing-indicator">
            <span></span>
            <span></span>
            <span></span>
          </div>
          <span className="text-sm text-[var(--app-muted)]">Nexus-Бро собирает понятный ответ…</span>
        </div>
      )}

      <div className="border-t border-white/45 p-4">
        <div className="soft-panel flex items-end gap-3 p-3">
          <textarea
            value={inputText}
            onChange={(event) => setInputText(event.target.value)}
            onKeyDown={handleMessageKeyDown}
            placeholder="Напиши вопрос — от простой темы до сложной домашки. Я подстроюсь под твой уровень."
            className="chat-textarea"
            rows={3}
            disabled={isLoading}
          />
          <button
            onClick={() => void handleSend()}
            disabled={!inputText.trim() || isLoading}
            className="brand-button h-12 min-w-[120px] disabled:cursor-not-allowed disabled:opacity-60"
            type="button"
          >
            {isLoading ? 'Думаю…' : 'Отправить'}
          </button>
        </div>
      </div>
    </section>
  );

  const renderHistoryTab = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="glass-card p-5">
        <div className="eyebrow">История чатов</div>
        <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
          Здесь сохраняются твои вопросы и ответы Nexus-Бро. Это удобно, чтобы возвращаться к прошлым темам и не терять ход разбора.
        </p>
      </div>

      {historyItems.length === 0 ? (
        <div className="glass-card p-5 text-sm text-[var(--app-muted)]">
          Пока пусто. Отправь первый вопрос — и история начнёт собираться автоматически.
        </div>
      ) : (
        historyItems.map((item) => (
          <article key={item.id} className="glass-card history-card p-5">
            <div className="history-card-head">
              <span className="mini-pill">{item.category ?? 'general'}</span>
              <span className="text-xs text-[var(--app-muted)]">
                {new Date(item.createdAt).toLocaleString('ru-RU')}
              </span>
            </div>
            <div className="history-card-label">Ты спросил</div>
            <div className="history-card-text">{item.message}</div>
            <div className="history-card-label mt-4">Ответ Nexus-Бро</div>
            <div className="history-card-text">{item.reply ?? 'Ответ пока не сохранён.'}</div>
            <button
              type="button"
              className="chip-button mt-4"
              onClick={() => pushPrompt(item.message)}
            >
              Продолжить тему
            </button>
          </article>
        ))
      )}
    </section>
  );

  const renderProgressTab = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="grid grid-cols-2 gap-3">
        {stats.map((stat) => (
          <div key={stat.label} className="glass-card p-4">
            <div className="stat-label">{stat.label}</div>
            <div className="stat-value">{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="glass-card p-5">
        <div className="eyebrow">Быстрый старт</div>
        <h2 className="mt-3 text-xl font-extrabold text-[var(--app-foreground)]">
          С чего удобно начать прямо сейчас
        </h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((prompt) => (
            <button key={prompt} className="chip-button" type="button" onClick={() => pushPrompt(prompt)}>
              {prompt}
            </button>
          ))}
        </div>
      </div>

      <div className="glass-card p-5">
        <div className="eyebrow">Free vs Pro</div>
        <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
          На Free есть 10 вопросов в неделю и базовая история. На Pro — безлимитные вопросы, больше учебного контекста, полная история и ускоренный прогресс по XP и коинам.
        </p>
      </div>
    </section>
  );

  const renderProTab = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="glass-card pro-hero-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="eyebrow">Подписка Pro</div>
            <h2 className="mt-3 text-2xl font-extrabold text-[var(--app-foreground)]">
              Безлимит и реальные привилегии
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--app-muted)]">
              Pro снимает лимит в 10 вопросов за неделю, даёт полную историю чатов, более подробные разборы и ускоренный прогресс по XP и коинам.
            </p>
          </div>
          <div className="grid gap-2 text-right">
            <span className="status-pill">{currentProfile.isPro ? 'Pro активен' : 'Базовый тариф'}</span>
            <span className="mini-pill">До: {formatExpiry(subscription?.proExpiry)}</span>
          </div>
        </div>
      </div>

      <div className="glass-card p-5">
        <div className="eyebrow">Что входит</div>
        <ul className="feature-list mt-4">
          {(subscription?.plans[1]?.features ?? []).map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      </div>

      <div className="grid gap-3">
        {(subscription?.plans ?? []).map((plan) => (
          <article
            key={plan.id}
            className={`glass-card plan-card p-5 ${plan.highlight ? 'plan-card-highlight' : ''}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="mini-pill inline-flex">{plan.badge}</div>
                <h3 className="mt-3 text-xl font-extrabold text-[var(--app-foreground)]">{plan.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">{plan.description}</p>
              </div>
              <div className="text-right">
                <div className="price-mark">{plan.priceStars} Stars</div>
                <div className="text-xs text-[var(--app-muted)]">или {plan.priceRub} ₽</div>
              </div>
            </div>

            <div className="payment-method-grid mt-4">
              {subscription?.paymentMethods.telegramStars && (
                <button
                  type="button"
                  className="brand-button w-full disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isBillingLoading}
                  onClick={() => void handleStarsUpgrade(plan.id)}
                >
                  {isBillingLoading ? 'Открываю…' : `Оплатить Stars`}
                </button>
              )}

              {subscription?.paymentMethods.bankCard && (
                <button
                  type="button"
                  className="secondary-button w-full disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isBillingLoading}
                  onClick={() => void handleAlternativeUpgrade(plan.id, 'bank_card')}
                >
                  Картой
                </button>
              )}

              {subscription?.paymentMethods.sbp && (
                <button
                  type="button"
                  className="secondary-button w-full disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isBillingLoading}
                  onClick={() => void handleAlternativeUpgrade(plan.id, 'sbp')}
                >
                  СБП
                </button>
              )}

              {subscription?.paymentMethods.crypto && (
                <button
                  type="button"
                  className="secondary-button w-full disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isBillingLoading}
                  onClick={() => void handleAlternativeUpgrade(plan.id, 'crypto')}
                >
                  Криптой
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="glass-card p-5">
        <div className="eyebrow">Последние платежи</div>
        <div className="mt-4 grid gap-3">
          {subscription?.recentPayments.length ? (
            subscription.recentPayments.map((payment) => (
              <div key={payment.id} className="payment-row">
                <div>
                  <div className="font-semibold text-[var(--app-foreground)]">
                    {payment.method ?? payment.provider}
                  </div>
                  <div className="text-xs text-[var(--app-muted)]">
                    {new Date(payment.createdAt).toLocaleString('ru-RU')}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="mini-pill">
                    {payment.amount} {payment.currency}
                  </span>
                  {(payment.status === 'pending' && payment.provider !== 'telegram_stars') && (
                    <button
                      type="button"
                      className="chip-button"
                      onClick={() => void handleCheckPayment(payment.id)}
                    >
                      Проверить оплату
                    </button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="text-sm text-[var(--app-muted)]">Платежей пока не было.</div>
          )}
        </div>
      </div>
    </section>
  );

  const renderProfileTab = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="glass-card p-5">
        <div className="eyebrow">Аккаунт</div>
        <h2 className="mt-3 text-xl font-extrabold text-[var(--app-foreground)]">
          Профиль подключён автоматически
        </h2>
        <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
          Отдельная регистрация не нужна: аккаунт создаётся сразу по твоему Telegram-профилю при первом входе в Mini App.
        </p>
      </div>

      <div className="glass-card p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="eyebrow">Тема</div>
            <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
              Можно оставить тему Telegram, а можно вручную переключать светлый и тёмный режим.
            </p>
          </div>
          <ThemeToggle themeMode={themeMode} onToggle={cycleThemeMode} />
        </div>
      </div>

      <div className="grid gap-3">
        <div className="profile-row">
          <span>Имя</span>
          <strong>{currentProfile.firstName ?? userName ?? 'Не указано'}</strong>
        </div>
        <div className="profile-row">
          <span>Username</span>
          <strong>{currentProfile.username ? `@${currentProfile.username}` : 'Не указан'}</strong>
        </div>
        <div className="profile-row">
          <span>Telegram ID</span>
          <strong>{currentProfile.telegramId}</strong>
        </div>
        <div className="profile-row">
          <span>Роль</span>
          <strong>{currentProfile.role === 'parent' ? 'Родитель' : 'Ученик'}</strong>
        </div>
        <div className="profile-row">
          <span>Тариф</span>
          <strong>
            {currentProfile.isPro
              ? `Pro до ${formatExpiry(subscription?.proExpiry)}`
              : `${limits?.weeklyLimit ?? 10} вопросов в неделю`}
          </strong>
        </div>
      </div>
    </section>
  );

  return (
    <div className="page-shell flex flex-col px-4 pb-28 pt-5" style={{ minHeight: viewportHeight }}>
      <section className="glass-card hero-panel animate-fade-up p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="eyebrow">ИИ-репетитор в Telegram</div>
            <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.03em] text-[var(--app-foreground)]">
              Nexus-Бро
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--app-muted)]">
              Объясняю сложные вещи спокойно, без душного тона и с нормальным темпом. Если вопрос уже задавал раньше, теперь ты всегда можешь вернуться к нему через историю.
            </p>
          </div>
          <div className="flex flex-col items-end gap-3">
            <ThemeToggle themeMode={themeMode} onToggle={cycleThemeMode} />
            <div className="hero-orb hidden sm:block" />
          </div>
        </div>
      </section>

      {isHistoryLoading ? (
        <section className="glass-card mt-4 p-5 text-sm text-[var(--app-muted)]">
          Загружаю диалог и историю…
        </section>
      ) : null}

      {!isHistoryLoading && activeTab === 'chat' && renderChatTab()}
      {!isHistoryLoading && activeTab === 'history' && renderHistoryTab()}
      {!isHistoryLoading && activeTab === 'progress' && renderProgressTab()}
      {!isHistoryLoading && activeTab === 'pro' && renderProTab()}
      {!isHistoryLoading && activeTab === 'profile' && renderProfileTab()}

      <BottomNav items={[...navItems]} activeId={activeTab} onChange={(id) => setActiveTab(id as StudentTab)} />
    </div>
  );
};

export default StudentPage;
