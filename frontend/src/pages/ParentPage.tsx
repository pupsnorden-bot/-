import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import BottomNav from '../components/BottomNav.js';
import ThemeToggle from '../components/ThemeToggle.js';
import {
  createAlternativeCheckout,
  createSubscriptionInvoice,
  getCheckoutStatus,
  getParentSummary,
  getSubscriptionStatus,
  requestParentReport,
  type FrontendUserProfile,
  type ParentSummaryResponse,
  type SubscriptionStatusResponse,
} from '../lib/api.js';
import { useTelegram } from '../hooks/useTelegram.js';

interface ParentPageProps {
  userId: string;
  profile: FrontendUserProfile;
}

type ParentTab = 'overview' | 'report' | 'pro' | 'profile';

const navItems = [
  { id: 'overview', label: 'Сводка', icon: '📊' },
  { id: 'report', label: 'Отчёт', icon: '📝' },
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

const ParentPage: React.FC<ParentPageProps> = ({ userId, profile }) => {
  const {
    viewportHeight,
    hapticImpact,
    hapticNotification,
    showAlert,
    themeMode,
    cycleThemeMode,
    openInvoice,
  } = useTelegram();
  const [activeTab, setActiveTab] = useState<ParentTab>('overview');
  const [summary, setSummary] = React.useState<ParentSummaryResponse | null>(null);
  const [subscription, setSubscription] = React.useState<SubscriptionStatusResponse | null>(null);
  const [currentProfile, setCurrentProfile] = React.useState(profile);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isSummaryLoading, setIsSummaryLoading] = React.useState(true);
  const [isBillingLoading, setIsBillingLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      try {
        setIsSummaryLoading(true);
        setError(null);

        const [nextSummary, nextSubscription] = await Promise.all([
          getParentSummary(userId),
          getSubscriptionStatus(userId),
        ]);

        if (isMounted) {
          setSummary(nextSummary);
          setSubscription(nextSubscription);
          setCurrentProfile(nextSubscription.user);
        }
      } catch (loadError) {
        if (isMounted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Не удалось загрузить данные родительской панели.',
          );
        }
      } finally {
        if (isMounted) {
          setIsSummaryLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      isMounted = false;
    };
  }, [userId]);

  const refreshSubscription = async () => {
    const nextSubscription = await getSubscriptionStatus(userId);
    setSubscription(nextSubscription);
    setCurrentProfile(nextSubscription.user);
  };

  const handleGenerateReport = async () => {
    try {
      setIsLoading(true);
      hapticImpact('medium');
      await requestParentReport(userId);
      hapticNotification('success');
      showAlert('Отчёт сформирован и отправлен вам в Telegram.');
    } catch (requestError) {
      const message =
        requestError instanceof Error ? requestError.message : 'Не удалось создать отчёт.';

      hapticNotification('error');
      showAlert(message);
    } finally {
      setIsLoading(false);
    }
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
          showAlert('Платёж не прошёл. Попробуйте ещё раз чуть позже.');
        }
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Не удалось открыть оплату подписки.';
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
      showAlert('Открыли страницу оплаты. После оплаты нажмите "Проверить оплату".');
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

      showAlert('Платёж ещё не завершён. Проверьте чуть позже.');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Не удалось проверить статус платежа.';
      hapticNotification('error');
      showAlert(message);
    }
  };

  const statCards = useMemo(() => {
    if (!summary) {
      return [];
    }

    return [
      { label: 'Средний настрой', value: `${(summary.avgSentiment * 100).toFixed(0)}%` },
      { label: 'Активные дни', value: `${summary.activeDays}/7` },
      { label: 'Сообщения', value: summary.totalMessages },
      { label: 'Главная тема', value: summary.mostActiveCategory },
    ];
  }, [summary]);

  if (isSummaryLoading) {
    return (
      <div className="page-shell flex min-h-screen items-center justify-center p-5" style={{ minHeight: viewportHeight }}>
        <div className="glass-card w-full max-w-md p-6 text-center text-[var(--app-muted)] shadow-[0_24px_80px_rgba(14,26,43,0.18)]">
          Загружаю статистику ребёнка…
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="page-shell flex min-h-screen items-center justify-center p-5" style={{ minHeight: viewportHeight }}>
        <div className="glass-card w-full max-w-md p-6 text-center text-[var(--app-foreground)] shadow-[0_24px_80px_rgba(14,26,43,0.18)]">
          {error ?? 'Не удалось загрузить данные для статистики ребёнка.'}
        </div>
      </div>
    );
  }

  const renderOverview = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="grid grid-cols-2 gap-3">
        {statCards.map((stat) => (
          <div key={stat.label} className="glass-card p-4">
            <div className="stat-label">{stat.label}</div>
            <div className="stat-value text-[clamp(1.05rem,2vw,1.55rem)]">{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="glass-card p-4">
        <div className="mb-4">
          <h2 className="text-lg font-bold text-[var(--app-foreground)]">Динамика настроения</h2>
          <p className="mt-1 text-sm text-[var(--app-muted)]">
            Чем выше линия, тем спокойнее и устойчивее выглядели диалоги ребёнка в этот день.
          </p>
        </div>
        <div className="chart-shell h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={summary.moodData} margin={{ left: -16, right: 8, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="moodFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#ff7a59" stopOpacity={0.42} />
                  <stop offset="100%" stopColor="#ff7a59" stopOpacity={0.06} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--app-line)" opacity={0.8} />
              <XAxis dataKey="date" stroke="var(--app-muted)" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis stroke="var(--app-muted)" tick={{ fontSize: 12 }} domain={[0, 1]} axisLine={false} tickLine={false} tickFormatter={(value) => `${Math.round(value * 100)}%`} />
              <Tooltip
                formatter={(value: number) => [`${Math.round(value * 100)}%`, 'Настроение']}
                contentStyle={{
                  backgroundColor: 'var(--app-elevated)',
                  borderColor: 'rgba(22,42,61,0.1)',
                  borderRadius: '16px',
                  boxShadow: '0 18px 50px rgba(14,26,43,0.16)',
                  color: 'var(--app-foreground)',
                }}
                labelStyle={{ color: 'var(--app-foreground)', fontWeight: 700 }}
              />
              <Area type="monotone" dataKey="mood" stroke="#ff7a59" strokeWidth={3} fill="url(#moodFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );

  const renderReport = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="glass-card p-5">
        <div className="eyebrow">Главная тема</div>
        <div className="mt-3 text-2xl font-extrabold text-[var(--app-foreground)]">{summary.mostActiveCategory}</div>
        <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
          Именно по этой теме ребёнок сейчас чаще всего задаёт вопросы. Обычно это хороший индикатор живого интереса или точки, где стоит добавить чуть больше поддержки.
        </p>
      </div>

      <div className="glass-card p-5">
        <div className="eyebrow">Отчёт для Telegram</div>
        <h3 className="mt-3 text-xl font-bold text-[var(--app-foreground)]">Сформировать свежую сводку</h3>
        <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">
          Я отправлю вам в Telegram краткий, но полезный отчёт по активности ребёнка: что даётся легче, где есть напряжение и как мягко поддержать прогресс.
        </p>
        <button
          onClick={() => void handleGenerateReport()}
          disabled={isLoading || summary.linkedChildren === 0}
          className="brand-button mt-4 w-full disabled:cursor-not-allowed disabled:opacity-60"
          type="button"
        >
          {isLoading ? 'Готовлю отчёт…' : 'Запросить отчёт'}
        </button>
        <p className="mt-3 text-center text-xs text-[var(--app-muted)]">
          {summary.linkedChildren > 0
            ? `Связано детей: ${summary.linkedChildren}`
            : 'Сначала привяжите хотя бы одного ребёнка к аккаунту, чтобы увидеть статистику.'}
        </p>
      </div>
    </section>
  );

  const renderPro = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="glass-card pro-hero-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="eyebrow">Parent Pro</div>
            <h2 className="mt-3 text-2xl font-extrabold text-[var(--app-foreground)]">
              Более спокойная и глубокая аналитика
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--app-muted)]">
              Pro для родителя делает отчёты богаче, помогает замечать динамику вовремя и мягко поддерживать ребёнка без лишнего давления.
            </p>
          </div>
          <div className="grid gap-2 text-right">
            <span className="status-pill">{currentProfile.isPro ? 'Pro активен' : 'Базовый тариф'}</span>
            <span className="mini-pill">До: {formatExpiry(subscription?.proExpiry)}</span>
          </div>
        </div>
      </div>

      <div className="glass-card p-5">
        <div className="eyebrow">Что даёт Pro</div>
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
                  {isBillingLoading ? 'Открываю…' : 'Оплатить Stars'}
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
                  {payment.status === 'pending' && payment.provider !== 'telegram_stars' && (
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

  const renderProfile = () => (
    <section className="mt-4 grid gap-4 pb-24">
      <div className="glass-card p-5">
        <div className="eyebrow">Профиль родителя</div>
        <h2 className="mt-3 text-xl font-extrabold text-[var(--app-foreground)]">
          Регистрация тоже автоматическая
        </h2>
        <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
          Отдельно регистрироваться не нужно: профиль создаётся автоматически по вашему Telegram-аккаунту, как только вы открываете Mini App.
        </p>
      </div>

      <div className="glass-card p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="eyebrow">Тема</div>
            <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
              Можно оставить тему Telegram или вручную переключать светлый и тёмный режим.
            </p>
          </div>
          <ThemeToggle themeMode={themeMode} onToggle={cycleThemeMode} />
        </div>
      </div>

      <div className="grid gap-3">
        <div className="profile-row"><span>Имя</span><strong>{currentProfile.firstName ?? 'Не указано'}</strong></div>
        <div className="profile-row"><span>Username</span><strong>{currentProfile.username ? `@${currentProfile.username}` : 'Не указан'}</strong></div>
        <div className="profile-row"><span>Telegram ID</span><strong>{currentProfile.telegramId}</strong></div>
        <div className="profile-row"><span>Статус</span><strong>{currentProfile.isPro ? `Pro до ${formatExpiry(subscription?.proExpiry)}` : 'Базовый тариф'}</strong></div>
        <div className="profile-row"><span>Коины</span><strong>{summary.coins}</strong></div>
      </div>
    </section>
  );

  return (
    <div className="page-shell flex flex-col px-4 pb-28 pt-5" style={{ minHeight: viewportHeight }}>
      <section className="glass-card hero-panel animate-fade-up p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="eyebrow">Родительская панель</div>
            <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.03em] text-[var(--app-foreground)]">
              Комфортный обзор прогресса
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--app-muted)]">
              Здесь видно активность ребёнка, эмоциональный фон и темы, в которых сейчас больше всего движения. Без перегруза и с понятной подачей.
            </p>
          </div>
          <div className="flex flex-col items-end gap-3">
            <ThemeToggle themeMode={themeMode} onToggle={cycleThemeMode} />
            <div className="hero-orb hidden sm:block" />
          </div>
        </div>
      </section>

      {activeTab === 'overview' && renderOverview()}
      {activeTab === 'report' && renderReport()}
      {activeTab === 'pro' && renderPro()}
      {activeTab === 'profile' && renderProfile()}

      <BottomNav items={[...navItems]} activeId={activeTab} onChange={(id) => setActiveTab(id as ParentTab)} />
    </div>
  );
};

export default ParentPage;
