# BotHost Uz

Multi-tenant Telegram Bot Hosting / Konstruktor + Telegram Mini App (Vercel + Supabase).

## Asosiy imkoniyatlar
- **Tezkor Konstruktor (avtomat):** foydalanuvchi `@BotFather` tokenini kiritadi → bot darhol `/api/bot/[id]` webhook'ida ishga tushadi (`/start` matni, tugmalar, rassilka, statistika).
- **Bot faylini yuborish:** `.py`, `.js`, `.zip`, `.txt`, `.json` (max 15 MB) fayl va ixtiyoriy shart/sharh matni Vercel diskida saqlanmasdan `sendDocument` orqali to'g'ridan-to'g'ri `ADMIN_TG_ID` ga yuboriladi. Bazaga (`bot_requests`) faqat metadata yoziladi.
- **Kontakt bilan ro'yxatdan o'tish:** `request_contact: true` (asosiy bot) va `Telegram.WebApp.requestContact()` (Mini App). Faqat `contact.user_id === sender_id` tasdiqlanib, 7 kunlik Free sinov muddati beriladi.
- **Admin panel (`/admin`):** faqat `ADMIN_TG_ID` uchun ochiq. Pastki menyuda Admin ikonkasi yo'q.
- **MacroDroid avto-tasdiqlash (`/api/sms`):** noyob summali to'lovlarni SMS orqali avtomatik tasdiqlaydi.

## Loyiha tuzilmasi
- `schema.sql` — Supabase PostgreSQL jadvallari, indekslar va RLS
- `vercel.json` — SPA fallback (`/* -> /index.html`, `/api/*` ga tegmasdan)
- `lib/` — `supabase.js`, `crypto.js` (AES-256-GCM), `telegram.js`, `auth.js` (`initData` HMAC-SHA256), `plans.js`
- `api/master.js` — asosiy bot webhook
- `api/bot/[id].js` — ulangan botlar uchun yagona webhook
- `api/sms.js` — MacroDroid SMS webhook
- `api/app/` — `me.js`, `bots.js`, `buttons.js`, `broadcast.js`, `payments.js`, `submit-file.js`, `admin.js`
- `src/` — React + Vite + Tailwind CSS Mini App va `/admin`

## Telefonda ulash bo'yicha qadam-baqadam yo'riqnoma

### 1. Supabase bazani sozlash
1. [supabase.com](https://supabase.com) ga kirib, yangi loyiha (Project) yarating.
2. **SQL Editor** bo'limiga `schema.sql` fayl matnini nusxalab **Run** bosing.
3. **Project Settings -> API** dan `Project URL` (`SUPABASE_URL`) va `service_role` kalitini (`SUPABASE_SERVICE_ROLE_KEY`) nusxalab oling.

### 2. GitHub'ga yuklash
1. Loyihani GitHub'dagi yangi (yoki mavjud) repozitoriyga yuklang.

### 3. Vercel'da ishga tushirish
1. [vercel.com](https://vercel.com) ga kirib, GitHub repozitoriyani **Import** qiling.
2. **Environment Variables** bo'limiga `.env.example` dagi barcha o'zgaruvchilarni kiriting:
   - `MASTER_BOT_TOKEN`
   - `MASTER_BOT_USERNAME` (`@` belgisiz)
   - `ADMIN_TG_ID`
   - `APP_URL` (`https://bothost-uz-app.vercel.app`)
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ENCRYPTION_KEY` (64 ta hex belgi = 32 bayt)
   - `MASTER_WEBHOOK_SECRET` (uzun tasodifiy satr)
   - `GROQ_API_KEY` (ixtiyoriy — Groq AI yordamchi va avtomatik bot sozlash uchun)
   - `GROQ_MODEL` (`llama-3.3-70b-versatile`)
   - `ADMIN_TG_ID_2` (ixtiyoriy — ikkinchi admin Telegram ID)
   - `SMS_SECRET` (uzun tasodifiy satr)
   - `ALLOWED_SMS_SENDERS` (`Humocard,Uzcard,Click,Payme,8800,3700`)
   - `PAYMENT_CARD`
3. **Deploy** tugmasini bosing.

> **AI & Konstruktor migratsiyasi:** Agar loyiha oldin yaratilgan Supabase bazasida ishlayotgan bo'lsa, Supabase → **SQL Editor** bo'limida `supabase_ai_migration.sql` faylini bir marta **Run** qiling (`bots.ai_enabled`, `bots.ai_prompt` va `user_states` jadvali qo'shiladi).

> **Eslatma (Vercel Hobby):** Bepul rejada Serverless Function request body hajmi ~4.5 MB bilan cheklangan. 15 MB fayl yuklash to'liq ishlashi uchun Pro reja yoki Telegram bot orqali fayl yuborish variantidan foydalanish mumkin.

### 4. Asosiy bot webhook'ini ulash (`setWebhook`)
Telefoningiz brauzerida quyidagi havolani oching (`<TOKEN>` va `<SECRET>` ni o'zingiznikiga almashtiring):
```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://bothost-uz-app.vercel.app/api/master&secret_token=<MASTER_WEBHOOK_SECRET>
```
Ekranda `"ok":true` chiqsa, webhook ulangan bo'ladi.

### 5. `@BotFather` Menu Button ulash
1. Telegram'da `@BotFather` ga kiring.
2. `/setmenubutton` yuboring -> asosiy botni tanlang.
3. URL sifatida `https://bothost-uz-app.vercel.app` manzilini kiriting.
4. Tugma nomiga `BotHost Uz` yozing.
5. Admin panelni ochish uchun asosiy botga `/admin` buyrug'ini yuboring.
