# Автоинструктор PRO

Кабинет инструктора по вождению: день с 7:00 до 20:00, ученики, доход, пробег и автозаполнение графика.

## Стек

- React и TanStack Start
- Данные на телефоне: SQLite (sql.js) и запасная копия в localStorage
- После входа книга синхронизируется в Postgres (Supabase через `DATABASE_URL`) только по id пользователя
- PWA: `public/manifest.webmanifest`, иконки 192 и 512
- В собранном приложении service worker: статика cache-first, запросы `/api` network-first
- Напоминания: разрешение браузера. OneSignal, если задан `VITE_ONESIGNAL_APP_ID`
- Ошибки: Sentry, если задан `VITE_SENTRY_DSN`

## Запуск

```bash
npm install
node scripts/copy-sql-wasm.mjs
npm run dev
```

Скопируйте `.env.example` в окружение и подставьте свои ключи. Секреты в репозиторий не входят.

![Главный экран](docs/home.jpg)
