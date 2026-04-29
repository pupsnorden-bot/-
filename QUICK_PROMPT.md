# 🚀 Быстрый промт для нейросети (Краткая версия)

## Проект: Nexus-Бро v2.0
**Telegram Mini App для учебы + AI-ассистент + Pro-подписка**
- Stack: TypeScript, React + Vite, Express, PostgreSQL, Telegraf
- Хостинг: Railway (миграция с Firebase завершена)
- GitHub: https://github.com/pupsnorden-bot/-

---

## 🎯 ГЛАВНАЯ ЗАДАЧА

Улучшить код и интерфейс проекта, исправить 4 критических ошибки:

### ❌ Ошибка 1: src/server.ts
**Проблема:** Port неправильно читается, webhook не регистрируется  
**Исправить:**
```typescript
// ❌ const PORT = Number(process.env.PORT ?? 3001);
// ✅ const PORT = Number(process.env.PORT || 3000);
```
- Добавить `await bot.telegram.setWebhook(fullWebhookUrl)` с проверкой
- URL вида: `https://domain/webhook/telegram/{BOT_TOKEN}`

### ❌ Ошибка 2: src/libs/firebase.ts
**Проблема:** Приватный ключ Firebase не парсится из environment  
**Исправить:**
```typescript
// ✅ Везде где используется FIREBASE_PRIVATE_KEY добавить:
.replace(/\\n/g, '\n')
// Пример:
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
```

### ❌ Ошибка 3: src/routes/api.ts (или src/app.ts)
**Проблема:** Отсутствуют эндпоинты для отчетов, нет CORS  
**Добавить:**
```typescript
// GET /api/analytics/parent/:parentId/reports
// GET /api/analytics/parent/:parentId/reports/:reportId
// POST /api/analytics/parent/:parentId/reports/:reportId/read

// CORS конфиг:
app.use(cors({
  origin: [process.env.WEBHOOK_DOMAIN || 'http://localhost:3000'],
  credentials: true
}));
```

### ❌ Ошибка 4: Railway Environment Variables
**Добавить в Railway dashboard:**
```
VITE_API_URL=https://ai-helper-nexus-production.up.railway.app/api
BOT_MODE=webhook
```

---

## ✨ УЛУЧШЕНИЯ ИНТЕРФЕЙСА

### StudentPage.tsx
- [ ] Добавить анимацию при переключении табов
- [ ] Skeleton loading вместо пустого состояния
- [ ] Typing indicator когда AI пишет
- [ ] Auto-scroll вниз при новых сообщениях
- [ ] Копировать/сохранить кнопки на ответы

### Progress Tab
- [ ] Интерактивный график (recharts hover)
- [ ] Badges для достижений
- [ ] Daily stats

### Pro Tab
- [ ] Таблица сравнения тарифов
- [ ] Иконки платежных методов
- [ ] Таймер оставшегося времени подписки

### Общее
- [ ] Dark mode проверка
- [ ] Мобильная оптимизация (проверить на iPhone)
- [ ] Error states (404, 500, offline)
- [ ] Accessibility (ARIA labels)

---

## 🧹 CODE QUALITY

### Обязательно:
- [ ] Все функции должны иметь явные типы (TypeScript strict)
- [ ] Нет `any`, только `unknown`
- [ ] Try-catch для всех API вызовов
- [ ] Логирование (Pino): error, warn, info, debug уровни
- [ ] Валидация входных данных (Zod)
- [ ] Не логировать секреты в production

### Optionals:
- [ ] React.memo() для списков
- [ ] Убрать unused imports
- [ ] JSDoc комментарии
- [ ] Проверить ESLint

---

## 📋 ЧЕКЛИСТ

**Перед тем, как начать:**
1. [ ] Ты понимаешь архитектуру (backend + frontend + database)
2. [ ] Знаешь, где находятся файлы для исправлений
3. [ ] Знаешь, какие env vars нужны

**Выполнение (в порядке):**
1. [ ] Исправить server.ts (PORT + webhook)
2. [ ] Исправить firebase.ts (private key replace)
3. [ ] Исправить api.ts (новые эндпоинты + CORS)
4. [ ] Улучшить интерфейс в StudentPage.tsx
5. [ ] Code cleanup (типы, логирование, error handling)

**После исправлений:**
```bash
npm run build  # Собрать backend + frontend
npm start      # Протестировать локально
git add -A
git commit -m "fix: [описание]"
git push       # Railway автоматически задеплоит
```

---

## 🔗 ФАЙЛЫ ДЛЯ РЕДАКТИРОВАНИЯ

```
c:\ai\
├── src\
│   ├── server.ts                 ← FIX #1
│   ├── libs\firebase.ts          ← FIX #2
│   ├── app.ts (или routes/api.ts) ← FIX #3 (проверь)
│   └── bot\index.ts              (просмотр только)
├── frontend\src\pages\
│   └── StudentPage.tsx           ← UI IMPROVEMENTS
└── package.json                  (не менять)
```

---

**ПОЛНЫЙ ПРОМТ:** Смотри [NEURAL_NETWORK_PROMPT.md](NEURAL_NETWORK_PROMPT.md) в репозитории для деталей.
