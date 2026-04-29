# Nexus-Бро v2.0

Telegram Mini App и бот с React frontend, Node.js backend, Prisma и PostgreSQL. Проект подготовлен под деплой в Railway без Firebase.

## Что внутри

- Telegram bot на `Telegraf`
- Mini App на `React + Vite`
- Backend на `Express + TypeScript`
- База на `PostgreSQL + Prisma`
- AI-ответы через Gemini с локальным fallback
- Родительская аналитика, магазин, Pro-подписка и чат-история

## Локальный запуск

1. Установите зависимости:

```bash
npm install
```

2. Создайте `.env` на основе `.env.example` и заполните минимум:

```env
DATABASE_URL=postgresql://...
BOT_TOKEN=...
GEMINI_API_KEY=...
WEBHOOK_SECRET=...
WEBHOOK_DOMAIN=https://your-app.up.railway.app
MINI_APP_URL=https://your-app.up.railway.app
```

3. Соберите проект:

```bash
npm run build
```

4. Запустите backend:

```bash
npm start
```

5. Для отдельной frontend-разработки:

```bash
npm run frontend:dev
```

По умолчанию:

- backend: `http://127.0.0.1:3001`
- frontend dev: `http://127.0.0.1:5173/?dev=true`

## Railway

Проект настроен так, чтобы Railway поднимал один сервис:

- сборка: `npm run build`
- старт: `npm run start:railway`
- healthcheck: `/health`

На старте Railway выполняется:

```bash
prisma db push && node dist/server.js
```

Это синхронизирует схему PostgreSQL перед запуском сервера.

### Обязательные Railway variables

- `DATABASE_URL`
- `BOT_TOKEN`
- `GEMINI_API_KEY`
- `WEBHOOK_SECRET`
- `WEBHOOK_DOMAIN`
- `MINI_APP_URL`
- `NODE_ENV=production`

### Рекомендуемые variables

- `ADMIN_IDS`
- `CRYPTO_PAY_TOKEN`
- `GEMINI_MODEL=gemini-2.5-flash`
- `LOG_LEVEL=info`

### Что указать в URL

- `WEBHOOK_DOMAIN=https://<your-app>.up.railway.app`
- `MINI_APP_URL=https://<your-app>.up.railway.app`
- `VITE_API_BASE_URL=https://<your-app>.up.railway.app`

## Важные маршруты

- `GET /health` — healthcheck
- `POST /api/users/sync` — синхронизация профиля
- `POST /api/chat` — чат с ИИ
- `GET /api/analytics/parent/:parentId/summary` — сводка для родителя
- `POST /api/analytics/parent/:parentId/report` — запрос отчёта
- `POST /webhook/telegram/<WEBHOOK_SECRET>` — webhook Telegram

## Что уже учтено

- фронт собирается в `dist/frontend` и раздаётся тем же backend
- корневой `/` открывает Mini App, а не JSON-заглушку
- `/api/*` не перехватывается SPA fallback
- бот и Mini App используют одну базу и одну Prisma-модель пользователей
- Telegram ID и внутренний `User.id` согласованы на уровне сервисов

## Команды

- `npm run build`
- `npm start`
- `npm run start:railway`
- `npm run db:migrate:prod`
- `npm run frontend:dev`
- `npm run frontend:build`
