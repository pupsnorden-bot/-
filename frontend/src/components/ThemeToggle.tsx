import React from 'react';

interface ThemeToggleProps {
  themeMode: 'light' | 'dark' | 'telegram';
  onToggle: () => void;
}

const LABELS: Record<ThemeToggleProps['themeMode'], string> = {
  telegram: 'Тема Telegram',
  light: 'Светлая тема',
  dark: 'Тёмная тема',
};

const ThemeToggle: React.FC<ThemeToggleProps> = ({ themeMode, onToggle }) => {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="theme-toggle"
      aria-label={`Переключить тему. Сейчас: ${LABELS[themeMode]}`}
      title={LABELS[themeMode]}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {themeMode === 'telegram' ? '🪄' : themeMode === 'dark' ? '🌙' : '☀️'}
      </span>
      <span className="theme-toggle-label">{LABELS[themeMode]}</span>
    </button>
  );
};

export default ThemeToggle;
