import React, { useEffect, useState } from 'react';
import ErrorBoundary from './components/ErrorBoundary.js';
import { syncUser, type FrontendUserProfile } from './lib/api.js';
import StudentPage from './pages/StudentPage.js';
import ParentPage from './pages/ParentPage.js';
import { useTelegram } from './hooks/useTelegram.js';

const App: React.FC = () => {
  const { user, isReady } = useTelegram();
  const [profile, setProfile] = useState<FrontendUserProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isReady || !user) {
      return;
    }

    let isMounted = true;

    const loadProfile = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const response = await syncUser({
          telegramId: user.id,
          username: user.username,
          firstName: user.first_name,
          lastName: user.last_name,
        });

        if (isMounted) {
          setProfile(response.user);
        }
      } catch (loadError) {
        if (isMounted) {
          setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить профиль.');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadProfile();

    return () => {
      isMounted = false;
    };
  }, [isReady, user]);

  const renderContent = () => {
    if (!isReady) {
      return (
        <div className="page-shell flex min-h-screen items-center justify-center p-5">
          <div className="glass-card w-full max-w-md p-6 text-center shadow-[0_24px_80px_rgba(14,26,43,0.18)]">
            <div className="eyebrow">Nexus-Бро</div>
            <h1 className="mt-2 text-3xl font-extrabold text-[var(--app-foreground)]">Загрузка Mini App</h1>
            <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
              Подожди секунду: подключаю Telegram, поднимаю интерфейс и готовлю твой профиль.
            </p>
          </div>
        </div>
      );
    }

    if (!user) {
      return (
        <div className="page-shell flex min-h-screen items-center justify-center p-5">
          <div className="glass-card w-full max-w-md p-6 text-center shadow-[0_24px_80px_rgba(14,26,43,0.18)]">
            <div className="eyebrow">Только через Telegram</div>
            <h1 className="mt-2 text-3xl font-extrabold text-[var(--app-foreground)]">Открой Mini App из бота</h1>
            <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
              Тогда мы автоматически создадим тебе профиль по Telegram-аккаунту и загрузим весь прогресс без отдельной регистрации.
            </p>
          </div>
        </div>
      );
    }

    if (error) {
      return (
        <div className="page-shell flex min-h-screen items-center justify-center p-5">
          <div className="glass-card w-full max-w-md p-6 text-center shadow-[0_24px_80px_rgba(14,26,43,0.18)]">
            <div className="eyebrow">Ошибка загрузки</div>
            <h1 className="mt-2 text-2xl font-extrabold text-[var(--app-foreground)]">Не удалось открыть профиль</h1>
            <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">{error}</p>
          </div>
        </div>
      );
    }

    if (isLoading || !profile) {
      return (
        <div className="page-shell flex min-h-screen items-center justify-center p-5">
          <div className="glass-card w-full max-w-md p-6 text-center shadow-[0_24px_80px_rgba(14,26,43,0.18)]">
            <div className="eyebrow">Почти готово</div>
            <h1 className="mt-2 text-3xl font-extrabold text-[var(--app-foreground)]">Создаю твой аккаунт</h1>
            <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
              Регистрация идет автоматически по Telegram-аккаунту. Ничего вручную вводить не нужно.
            </p>
          </div>
        </div>
      );
    }

    if (profile.role === 'parent') {
      return <ParentPage userId={profile.id} profile={profile} />;
    }

    return (
      <StudentPage
        userId={profile.id}
        userName={profile.firstName ?? profile.username}
        profile={profile}
      />
    );
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen text-[var(--app-foreground)]">{renderContent()}</div>
    </ErrorBoundary>
  );
};

export default App;
