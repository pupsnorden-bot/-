# 🤖 Подробный промт для улучшения Nexus-Бро v2.0

## 📋 ЧАСТЬ 1: ОПИСАНИЕ ПРОЕКТА

### Общая информация
**Название:** Nexus-Бро v2.0 — Telegram Mini App для обучения с ИИ  
**Цель:** Помощь студентам в учебе через AI-ассистента в Telegram, с системой достижений, Pro-подпиской и родительской аналитикой  
**Стек:** Node.js (TypeScript) + React + Vite + Express + PostgreSQL + Prisma + Telegraf  
**Хостинг:** Railway  
**Статус:** Перемещен с Firebase на Railway как полностью серверное приложение  

### Сценарий использования
1. Студент открывает Telegram и отправляет `/app` боту
2. Бот открывает Mini App в Web-интерфейсе (React)
3. Студент может:
   - Задавать вопросы AI-ассистенту (Gemini)
   - Просматривать историю вопросов
   - Видеть прогресс (XP, уровень, монеты, серия)
   - Купить Pro-подписку для безлимитных ответов
   - Управлять профилем
4. Родитель может просматривать аналитику через отдельный интерфейс

---

## 🏗️ ЧАСТЬ 2: АРХИТЕКТУРА СИСТЕМЫ

### Структура проекта

```
/
├── src/                           # Backend TypeScript
│   ├── server.ts                 # 🚨 ГЛАВНЫЙ ВХОД (требует исправлений)
│   ├── app.ts                    # Express app + Telegram webhook
│   ├── bot/                      # Telegram bot handlers
│   │   └── index.ts             # Commands, buttons, message processing
│   ├── services/                 # Бизнес-логика
│   │   ├── ai.service.ts        # Gemini API + локальный fallback
│   │   ├── chat.service.ts      # История вопросов/ответов
│   │   ├── user.service.ts      # Профили пользователей
│   │   ├── payment.service.ts   # Pro-подписка, платежи
│   │   ├── economy.service.ts   # XP, монеты, уровни
│   │   └── analytics.service.ts # Отчеты для родителей
│   ├── libs/                     # Утилиты
│   │   ├── firebase.ts          # 🚨 Firebase инициализация (требует .replace())
│   │   ├── db.ts                # Prisma инициализация
│   │   └── logger.ts            # Pino логирование
│   ├── config/                   # Константы
│   │   └── constants.ts         # XP, coins, лимиты
│   ├── types/                    # TypeScript типы
│   ├── validators/               # Zod валидация
│   └── routes/                   # 🚨 API маршруты (требует новых эндпоинтов)
│
├── frontend/                      # React + Vite
│   ├── src/
│   │   ├── pages/
│   │   │   ├── StudentPage.tsx  # Главный интерфейс студента
│   │   │   └── ParentPage.tsx   # Интерфейс родителя
│   │   ├── components/          # UI компоненты
│   │   │   ├── MessageBubble.tsx
│   │   │   ├── BottomNav.tsx
│   │   │   ├── ThemeToggle.tsx
│   │   │   └── ErrorBoundary.tsx
│   │   ├── hooks/
│   │   │   └── useTelegram.ts   # Интеграция с Telegram Web App API
│   │   ├── lib/
│   │   │   └── api.ts           # API клиент
│   │   └── App.tsx              # Root компонент
│   └── vite.config.ts
│
├── prisma/
│   └── schema.prisma            # БД схема (PostgreSQL)
│
├── railway.json                  # Railway конфигурация
├── Dockerfile                    # Docker для Railway
├── package.json                  # Зависимости
├── tsconfig.json               # TypeScript конфиг
└── .env.example                # Пример переменных окружения
```

### Поток данных

```
Пользователь (Telegram)
    ↓
Telegram Bot (@nexus_bro_bot)
    ├─ /start → Синхронизация профиля
    ├─ /app → Открытие Mini App (React)
    └─ /shop, /pro, /report → Обработка команд
    ↓
Express Server (Port 3000 локально, 8080 в Railway)
    ├─ Webhook: POST /webhook/telegram/{SECRET}
    ├─ API: GET/POST /api/chat, /api/users/sync, /api/analytics/*
    └─ Static: Serve React app из dist/frontend/
    ↓
PostgreSQL Database (Railway)
    ├─ users
    ├─ chat_messages
    ├─ subscriptions
    └─ analytics_events
    ↓
Gemini API (Google)
    └─ Генерация AI-ответов
```

---

## 🎨 ЧАСТЬ 3: ИНТЕРФЕЙС И КОМПОНЕНТЫ

### Frontend структура (React + Tailwind)

#### StudentPage.tsx — Главный интерфейс студента

**Вкладки (TabComponent):**

1. **💬 Чат** (активная по умолчанию)
   - Поле ввода с быстрыми подсказками
   - Список сообщений (Virtuoso для оптимизации)
   - Информация о лимитах вопросов на неделю
   - Кнопка "Заморозить серию" (5 попыток в день)
   - Отправка сообщения: POST /api/chat

2. **🗂️ История**
   - Все предыдущие Q&A
   - Поиск по тексту
   - Удаление отдельных вопросов
   - GET /api/chat/history

3. **📈 Прогресс**
   - Текущий уровень / XP до следующего
   - Баланс монет
   - Текущая серия дней
   - График прогресса (Recharts)
   - Достижения

4. **👑 Pro**
   - Текущий статус подписки
   - Доступные тарифы:
     - Pro на 1 месяц (100 звезд / 790 ₽)
     - Pro на 3 месяца (250 звезд / 1990 ₽)
     - Pro на 12 месяцев (800 звезд / 5990 ₽)
   - Методы оплаты:
     - Через Telegram Stars
     - Через Сryptopay (альтернативный checkout)

5. **👤 Профиль**
   - Имя, username
   - ID родителя (если привязан)
   - Toggle темы (light/dark)
   - Кнопка /link для привязки к родителю

#### BottomNav.tsx
- 5 кнопок навигации
- Active state UI
- Иконки emoji для мобильной оптимизации

#### MessageBubble.tsx
- Балун сообщения (user = синий, AI = серый)
- Время сообщения
- Markdown/формление текста

#### ThemeToggle.tsx
- Toggle между light/dark mode
- Persisted в localStorage

#### ParentPage.tsx
- Сводка по ученикам
- Аналитика (все вопросы, прогресс, активность)
- Export отчетов

### Элементы UI

**Цветовая схема:**
- Primary: Blue-600 (для активных элементов)
- Background: White (light) / Gray-900 (dark)
- Text: Gray-900 (light) / Gray-100 (dark)
- Accent: Purple (Pro), Green (Success), Red (Error)

**Компоненты:**
- Input fields с плейсхолдерами
- Buttons (primary, secondary, danger)
- Cards для контента
- Spinners для загрузки
- Toast notifications для ошибок

---

## 🔧 ЧАСТЬ 4: ПРОДЕЛАННЫЕ ДЕЙСТВИЯ

### ✅ Завершено (до этого момента)

1. **Миграция с Firebase на Railway**
   - ✅ Удалены функции Cloud Functions
   - ✅ Удален firebase:deploy скрипт
   - ✅ PostgreSQL БД на Railway активна
   - ✅ Webhook Telegram настроен

2. **Полная реализация функциональности**
   - ✅ Telegram bot с командами (/start, /app, /link, /shop, /pro, /report)
   - ✅ Chats API (POST /api/chat) с Gemini
   - ✅ Профили пользователей с синхронизацией
   - ✅ Pro-подписка с интеграцией Telegram Stars
   - ✅ Система XP/монет/уровней
   - ✅ React Mini App с 5 вкладками

3. **Деплоймент**
   - ✅ Express запускается на PORT из env (3000 локально, 8080 на Railway)
   - ✅ Frontend собирается в dist/frontend/
   - ✅ Webhook путь с секретом: /webhook/telegram/{WEBHOOK_SECRET}
   - ✅ GitHub репозиторий создан: pupsnorden-bot/-

### ⚠️ Требует исправлений

---

## 🚨 ЧАСТЬ 5: ОБЯЗАТЕЛЬНЫЕ ИСПРАВЛЕНИЯ

### 1️⃣ Файл: src/server.ts (Запуск и Webhook)

**Проблема:**
- ❌ PORT жестко задан: `Number(process.env.PORT ?? 3001)`
- Railway требует прослушивания на PORT из окружения (обычно 8080)
- ❌ await bot.telegram.setWebhook() не вызывается в инициализации
- Telegram не знает, куда слать сообщения
- ❌ Путь webhook без полного URL + токена бота

**Требуется исправить:**
```typescript
// ❌ НЕПРАВИЛЬНО:
const PORT = Number(process.env.PORT ?? 3001);

// ✅ ПРАВИЛЬНО:
const PORT = Number(process.env.PORT ?? 3000);
// или даже лучше использовать без значения по умолчанию для Railway
const PORT = Number(process.env.PORT || 3000);
```

```typescript
// ❌ НЕПРАВИЛЬНО:
if (process.env.NODE_ENV === 'production' && webhookPath) {
  if (!WEBHOOK_DOMAIN) return;
  await ensureTelegramWebhookConfigured(bot, webhookPath);
  return;
}

// ✅ ПРАВИЛЬНО:
// 1. Убедиться, что bot.telegram.setWebhook вызывается с правильным URL
// 2. URL должен быть вида: https://domain/webhook/telegram/{BOT_TOKEN}
// или https://domain/webhook/telegram/{WEBHOOK_SECRET}
// 3. Использовать bot.telegram.setWebhook с allowedUpdates
```

**Задание:**
- [ ] Заменить PORT на `process.env.PORT || 3000`
- [ ] Убедиться, что в ensureTelegramWebhookConfigured вызывается `bot.telegram.setWebhook()` с полным URL
- [ ] Добавить секретный путь: `/webhook/telegram/${BOT_TOKEN}` вместо простого `/webhook/telegram`
- [ ] Добавить error handling для webhook setup
- [ ] Логировать webhook URL (но без токена в логах)

---

### 2️⃣ Файл: src/libs/firebase.ts (Доступ к БД)

**Проблема:**
- ❌ FIREBASE_PRIVATE_KEY из Railway env не парсится правильно
- Символы `\n` хранятся как строка, а не как символ новой строки
- Firebase выдает ошибку авторизации: "Invalid private key"

**Требуется исправить:**
```typescript
// ❌ НЕПРАВИЛЬНО:
const privateKey = process.env.FIREBASE_PRIVATE_KEY;
// Result: "-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----"
// ✗ \n — это две символа, не newline

// ✅ ПРАВИЛЬНО:
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
// Result: "-----BEGIN PRIVATE KEY-----
// MIIEvQIB...
// -----END PRIVATE KEY-----"
// ✓ \n — это реальный newline
```

**Задание:**
- [ ] Найти все места, где используется FIREBASE_PRIVATE_KEY
- [ ] Добавить `.replace(/\\n/g, '\n')` при чтении из env
- [ ] То же самое для других многострочных JSON полей из env
- [ ] Добавить проверку: если Firebase не инициализирован, выдать понятную ошибку

---

### 3️⃣ Файл: src/routes/api.ts (API для Mini App)

**Проблема:**
- ❌ Эндпоинты для истории отчетов отсутствуют:
  - `GET /api/analytics/parent/:parentId/reports` — вернуть список отчетов
  - `GET /api/analytics/parent/:parentId/reports/:reportId` — деталь отчета
  - `POST /api/analytics/parent/:parentId/reports/:reportId/read` — отметить как прочитанное
- Frontend пытается их вызвать, получает 404
- ❌ CORS не настроен для Railway домена

**Требуется исправить:**

```typescript
// ❌ НЕПРАВИЛЬНО:
// В api.ts нет маршрутов для отчетов

// ✅ ПРАВИЛЬНО:
// Добавить эндпоинты:

// GET /api/analytics/parent/:parentId/reports
// Возвращает массив:
// [
//   { id, date, title, summary, isRead }
// ]

// GET /api/analytics/parent/:parentId/reports/:reportId
// Возвращает объект:
// {
//   id, date, title, summary, details: {
//     studentName, questionsCount, topTopics, etc
//   }, isRead
// }

// POST /api/analytics/parent/:parentId/reports/:reportId/read
// Тело: { isRead: true }
// Возвращает: { success: true }
```

```typescript
// ❌ НЕПРАВИЛЬНО:
app.use(cors()); // Разрешает всем

// ✅ ПРАВИЛЬНО:
import cors from 'cors';

app.use(cors({
  origin: [
    'https://ai-helper-nexus-production.up.railway.app',
    process.env.WEBHOOK_DOMAIN || 'http://localhost:3000'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
```

**Задание:**
- [ ] Создать (или найти) файл src/routes/api.ts
- [ ] Добавить GET /api/analytics/parent/:parentId/reports
- [ ] Добавить GET /api/analytics/parent/:parentId/reports/:reportId
- [ ] Добавить POST /api/analytics/parent/:parentId/reports/:reportId/read
- [ ] Настроить CORS правильно (используя WEBHOOK_DOMAIN из env)
- [ ] Добавить authentication: проверить, что родитель может видеть только свои отчеты
- [ ] Добавить rate limiting для API

---

### 4️⃣ Railway Environment Variables

**Проблема:**
- ❌ VITE_API_URL не установлена (frontend не знает URL backend)
- ❌ BOT_MODE не указан (может быть polling вместо webhook)

**Требуется установить в Railway:**

```bash
# Основные (уже установлены)
BOT_TOKEN=8748201280:AAEdj_6iSh4e61prkJXal_Rah9Ln3GJZzNE
GEMINI_API_KEY=AIzaSyCyppfx81QdTcNyzEphgFnr4TZlugfMGdE
WEBHOOK_SECRET=nexus_bro_webhook_secret_2024
WEBHOOK_DOMAIN=https://ai-helper-nexus-production.up.railway.app
MINI_APP_URL=https://ai-helper-nexus-production.up.railway.app
NODE_ENV=production
DATABASE_URL=postgresql://postgres:PASSWORD@postgres.railway.internal:5432/railway

# Требуется добавить:
VITE_API_URL=https://ai-helper-nexus-production.up.railway.app/api
BOT_MODE=webhook
GEMINI_MODEL=gemini-2.5-flash
LOG_LEVEL=info
```

**Задание:**
- [ ] Добавить VITE_API_URL в Railway
- [ ] Убедиться, что BOT_MODE=webhook
- [ ] Проверить, что frontend use VITE_API_URL при вызове /api/*

---

## ✨ ЧАСТЬ 6: РЕКОМЕНДАЦИИ ПО УЛУЧШЕНИЮ ИНТЕРФЕЙСА

### UI/UX улучшения

1. **StudentPage.tsx**
   - [ ] Добавить анимацию при переходе между табами
   - [ ] Показывать skeleton loading вместо пустого состояния
   - [ ] Добавить pull-to-refresh на мобильных устройствах
   - [ ] Сообщения должны auto-scroll вниз при появлении новых
   - [ ] Добавить эмодзи реакции на ответы AI

2. **Chat Tab**
   - [ ] Показывать typing indicator когда AI пишет ответ
   - [ ] Добавить кнопки "Скопировать", "Сохранить" для каждого ответа
   - [ ] Показывать время генерации ответа ("Ответ за 2.3с")
   - [ ] Если лимит на неделю кончился, показать красный баннер + предложить Pro

3. **Pro Tab**
   - [ ] Иконки платежных методов (Telegram Stars, Cryptopay)
   - [ ] Таблица сравнения тарифов (1м vs 3м vs 12м)
   - [ ] Показывать оставшееся время подписки (красный таймер)
   - [ ] After purchase: конфирмейшн скрин с checkmark анимацией

4. **Progress Tab**
   - [ ] Интерактивный график (hover = показывать детали)
   - [ ] Нижняя статистика: daily avg questions, total XP earned
   - [ ] Badges за достижения (1-я подписка, 100 вопросов, серия на неделю)

5. **Общее**
   - [ ] Добавить404 / ошибки состояния (404, 500, offline)
   - [ ] Темный режим (уже есть, но нужна проверка)
   - [ ] Мобильная оптимизация (проверить на малых экранах)
   - [ ] Accessibility: ARIA labels, клавиатурная навигация

---

## 🧹 ЧАСТЬ 7: ТРЕБОВАНИЯ К КОДУ

### Code Quality

**TypeScript**
- [ ] Все функции должны иметь явные типы возвращаемого значения
- [ ] Использовать `never` для функций, которые не возвращают значение
- [ ] Избегать `any`, использовать `unknown` для безопасности
- [ ] Интерфейсы перед реализацией

**Error Handling**
- [ ] Всегда try-catch API вызовы
- [ ] Выдавать понятные сообщения пользователю (не raw ошибки)
- [ ] Логировать stack trace в console (dev) и отправлять на сервер (prod)
- [ ] Graceful degradation: если AI недоступен, показать fallback ответ

**Performance**
- [ ] Использовать React.memo() для компонентов списков
- [ ] Virtualization (Virtuoso) для длинных списков
- [ ] Ленивая загрузка изображений
- [ ] Кэширование API ответов (useQuery, SWR, или React Query)

**Security**
- [ ] Никогда не отправлять секреты на frontend
- [ ] Validировать все входные данные на backend (Zod)
- [ ] Использовать HTTPS везде
- [ ] Защита от CSRF (CORS правильный, SameSite cookies)

**Logging**
- [ ] Использовать Pino для структурированного логирования
- [ ] Разные уровни: error, warn, info, debug
- [ ] В production: НЕ логировать конфиденциальные данные (токены, пароли)
- [ ] Добавлять request ID для трейсирования

---

## 📝 ЧАСТЬ 8: ЧЕКЛИСТ ДЛЯ НЕЙРОСЕТИ

Прошу тебя выполнить в точном порядке:

### ✅ Этап 1: Анализ (только читать, не менять)
- [ ] Прочитать src/server.ts и убедиться, что порт правильно читается из env
- [ ] Проверить src/libs/firebase.ts на предмет .replace(/\\n/g, '\n')
- [ ] Посчитать, сколько всего эндпоинтов в api.ts
- [ ] Проверить наличие CORS конфигурации

### ✅ Этап 2: Исправления (критические)
- [ ] Исправить server.ts: PORT и webhook URL
- [ ] Исправить firebase.ts: добавить .replace() для private key
- [ ] Создать/дополнить api.ts с новыми эндпоинтами для отчетов
- [ ] Настроить CORS в api.ts

### ✅ Этап 3: Улучшения интерфейса
- [ ] Добавить анимацию переходов между табами
- [ ] Улучшить состояния загрузки (skeletons)
- [ ] Добавить обработку ошибок (показывать пользователю)
- [ ] Оптимизировать re-renders (React.memo)

### ✅ Этап 4: Code cleanup
- [ ] Убрать unused переменные и imports
- [ ] Унифицировать стиль кода (indentation, naming)
- [ ] Добавить JSDoc комментарии для public функций
- [ ] Проверить на eslint правила

### ✅ Этап 5: Логирование и безопасность
- [ ] Улучшить логирование (структурированное, разные уровни)
- [ ] Добавить rate limiting на API
- [ ] Валидировать все входные параметры (Zod)
- [ ] Убедиться, что секреты не попадают на frontend

---

## 🎯 ФИНАЛЬНЫЕ ТРЕБОВАНИЯ

### Стандарты кода
- **TypeScript:** strict mode включен
- **Линтинг:** ESLint конфиг строгий
- **Форматирование:** 2 пробела, semicolons везде
- **Именование:** camelCase для переменных, PascalCase для типов/компонентов

### Документирование
- Добавить JSDoc комментарии
- Описать все новые функции
- Указать типы параметров и возвращаемого значения
- Пример использования для публичных функций

### Тестирование
- [ ] Протестировать все новые эндпоинты в Postman/Insomnia
- [ ] Проверить frontend в разных браузерах (Chrome, Safari, Firefox)
- [ ] Мобильная проверка (iPhone 12, Android)
- [ ] Проверить в Telegram Web App (разные версии Telegram)

### Деплоймент
- [ ] После изменений локально: `npm run build && npm start`
- [ ] Убедиться, что нет ошибок в console
- [ ] Проверить логи на Railway
- [ ] Протестировать в Telegram боте
- [ ] Запушить в GitHub: `git add -A && git commit -m "..." && git push`
- [ ] Railway автоматически пересоберет и задеплоит

---

## 📞 ПРИ ВОПРОСАХ

Если нейросеть запутается:
- Переиспользуй это описание как источник истины
- Если не знаешь деталь — спрашивай у разработчика
- Не генерируй код просто так, только если есть четкая задача
- Приоритет: исправления в order (1, 2, 3, 4), потом улучшения

**Начни с этапа 2 (исправления), затем переходи к улучшениям.**
