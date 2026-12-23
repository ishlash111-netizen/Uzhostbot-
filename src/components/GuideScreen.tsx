import { useState } from 'react';
import { Bot, ChevronDown } from 'lucide-react';

interface GuideItem {
  id: string;
  title: string;
  steps: string[];
}

const GUIDE_ITEMS: GuideItem[] = [
  {
    id: 'token',
    title: '1. @BotFather dan token olish',
    steps: [
      "Telegram qidiruvida @BotFather botini oching va /newbot buyrug'ini yuboring.",
      "Botingiz uchun nom va oxiri 'bot' bilan tugaydigan username tanlang.",
      "Berilgan tokenni nusxalang (masalan: 123456:AAH...). Uni hech kimga bermang.",
    ],
  },
  {
    id: 'connect',
    title: '2. Botni Tezkor Konstruktorga ulash',
    steps: [
      "Botlarim bo'limida 'Yangi bot qo'shish' tugmasini bosing.",
      "'Tezkor Konstruktor' oynasida token va /start matnini kiriting.",
      "Bot darhol webhook'ga ulanadi. Keyin tugmalar va rassilkalarni boshqarishingiz mumkin.",
    ],
  },
  {
    id: 'file',
    title: '3. Tayyor bot faylini yuborish',
    steps: [
      "'Bot faylini yuborish' bo'limidan .py, .js, .zip, .txt yoki .json (max 15 MB) faylni tanlang.",
      "Kerak bo'lsa, tagidagi maydonga talab yoki sharhlaringizni yozing.",
      "Ariza to'g'ridan-to'g'ri administratorga yuboriladi va tez orada ko'rib chiqiladi.",
    ],
  },
  {
    id: 'payment',
    title: "4. To'lov va avtomatik faollashtirish",
    steps: [
      "Tariflar bo'limida Oylik yoki Yillik davrni tanlab, Pro yoki Biznes tugmasini bosing.",
      "Tizim sizga noyob summa (masalan, 20 042 so'm) yaratadi — aynan shu summani o'tkazing.",
      "SMS orqali avtomatik tasdiqlanadi yoki chek rasmini asosiy botga yuborishingiz mumkin.",
    ],
  },
  {
    id: 'deploy',
    title: '5. Platformani telefonda ulash (Admin uchun)',
    steps: [
      "Supabase: yangi loyiha yarating, SQL Editor'ga schema.sql faylini joylab Run bosing. Project URL va service_role key'ni nusxalang.",
      "GitHub: ushbu repozitoriyni GitHub akkauntingizga yuklang.",
      "Vercel: GitHub repo'ni import qiling, .env.example dagi barcha Environment Variables qiymatlarini kiriting va Deploy bosing.",
      "setWebhook: brauzerda https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://bothost-uz-app.vercel.app/api/master&secret_token=<MASTER_WEBHOOK_SECRET> havolasini oching.",
      "@BotFather Menu Button: /setmenubutton buyrug'i bilan asosiy botga https://bothost-uz-app.vercel.app manzilini ulang.",
    ],
  },
];

export function GuideScreen() {
  const [openId, setOpenId] = useState<string>('token');

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
          <Bot className="w-5 h-5" strokeWidth={2.2} />
        </div>
        <h1 className="text-[20px] font-bold tracking-tight text-[#0F172A]">
          Qo&apos;llanma
        </h1>
      </header>

      <p className="text-[14px] text-[#64748B] leading-relaxed">
        BotHost Uz bilan bot yaratish, fayl yuborish va obunani boshqarish bo&apos;yicha qisqa ko&apos;rsatmalar.
      </p>

      <div className="flex flex-col gap-3">
        {GUIDE_ITEMS.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div
              key={item.id}
              className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? '' : item.id)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition-colors"
              >
                <span className="text-[15px] font-semibold text-[#0F172A]">
                  {item.title}
                </span>
                <ChevronDown
                  className={`w-5 h-5 text-[#64748B] shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180 text-[#2563EB]' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-4 pb-4 pt-1 border-t border-[#F1F5F9]">
                  <ol className="flex flex-col gap-2 list-decimal list-inside text-[13px] text-[#475569] leading-relaxed">
                    {item.steps.map((step, idx) => (
                      <li key={idx} className="break-words">
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
