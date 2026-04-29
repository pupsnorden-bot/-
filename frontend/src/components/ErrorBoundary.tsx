import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: undefined,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="page-shell flex min-h-screen items-center justify-center p-5">
          <div className="glass-card max-w-md p-6 text-center text-[var(--app-foreground)] shadow-[0_24px_80px_rgba(14,26,43,0.22)]">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[rgba(255,107,107,0.14)] text-2xl">
              !
            </div>
            <h2 className="text-2xl font-extrabold">Что-то пошло не так</h2>
            <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">
              Приложение столкнулось с ошибкой. Обнови страницу или открой Mini App заново из Telegram.
            </p>
            <button className="brand-button mt-5 w-full" onClick={() => window.location.reload()}>
              Обновить
            </button>
            {import.meta.env.DEV && this.state.error && (
              <details className="mt-4 rounded-2xl border border-white/50 bg-white/45 p-4 text-left text-xs text-[var(--app-muted)]">
                <summary className="cursor-pointer font-semibold text-[var(--app-foreground)]">
                  Текст ошибки
                </summary>
                <pre className="mt-3 overflow-auto whitespace-pre-wrap">{this.state.error.toString()}</pre>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
