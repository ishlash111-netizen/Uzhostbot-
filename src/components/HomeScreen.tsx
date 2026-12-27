import {
  Bot,
  ChevronRight,
  CloudUpload,
  RefreshCw,
  Rocket,
  Terminal,
  Wallet,
  Zap,
} from 'lucide-react';
import type { BotItem, UserProfile } from '../types';
import { hapticLight } from '../lib/telegram';

interface HomeScreenProps {
  user: UserProfile;
  bots: BotItem[];
  onDeployClick: () => void;
  onOpenPlans: () => void;
  onOpenServices: () => void;
  onOpenBot: (bot: BotItem) => void;
}

export function HomeScreen({
  user,
  bots,
  onDeployClick,
  onOpenPlans,
  onOpenServices,
  onOpenBot,
}: HomeScreenProps) {
  return (
    <div className="flex flex-col gap-6">
      {/* Hero Liquid Glass Card */}
      <article className="w-full p-5 rounded-[20px] liquid-glass-card flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <span
            role="status"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#D1FAE5] text-[#065F46] text-[12px] font-semibold tabular-nums"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#059669] animate-pulse" aria-hidden="true" />
            <span>99.98% Uptime</span>
          </span>
          <span className="font-mono text-[12px] text-[#424656]">TAS • FRA</span>
        </div>

        <header className="flex flex-col gap-2">
          <h1 className="font-headline text-[30px] font-bold leading-[36px] tracking-[-0.4px] text-[#191B24] text-balance">
            Telegram botingiz uchun 24/7 bulutli uy
          </h1>
          <p className="text-[14px] leading-[20px] text-[#424656] text-pretty">
            Python va Node.js botlarni 1 daqiqada serverga yuklang, qolganini biz boshqaramiz.
          </p>
        </header>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => {
              hapticLight();
              onDeployClick();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] active:scale-[0.99] text-white text-[14px] font-semibold shadow-[0_8px_20px_-6px_rgba(0,80,203,0.45)] transition-all"
          >
            <Rocket className="w-[18px] h-[18px]" strokeWidth={2.2} />
            <span>Botni joylashtirish</span>
          </button>
        </div>
      </article>

      {/* Quick Metrics Grid */}
      <section aria-label="Asosiy ko'rsatkichlar" className="grid grid-cols-2 gap-3 items-stretch">
        <button
          type="button"
          onClick={() => {
            hapticLight();
            onOpenServices();
          }}
          className="h-full text-left p-4 rounded-[20px] liquid-glass-card flex flex-col justify-between gap-2.5 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-[10px] bg-[#FEF3C7] text-[#78350F]">
              <Zap className="w-4 h-4 fill-current" />
            </span>
            <span className="text-[12px] font-medium text-[#424656]">Tezlik</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-[20px] font-bold text-[#191B24] tabular-nums leading-[26px]">
              12 ms
            </span>
            <span className="text-[12px] text-[#424656]">O&apos;rtacha ping</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticLight();
            onOpenPlans();
          }}
          className="h-full text-left p-4 rounded-[20px] liquid-glass-card flex flex-col justify-between gap-2.5 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-[10px] bg-[#F2F3FF] text-[#0050CB]">
              <Wallet className="w-4 h-4" />
            </span>
            <span className="text-[12px] font-medium text-[#424656]">Narx</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-[20px] font-bold text-[#191B24] tabular-nums leading-[26px]">
              20 000
            </span>
            <span className="text-[12px] text-[#424656]">so&apos;m / oydan</span>
          </div>
        </button>
      </section>

      {/* Active bots shortcut if user has any */}
      {bots.length > 0 && (
        <section className="flex flex-col gap-2.5" aria-label="Faol botlarim">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
              Mening botlarim
            </h2>
            <button
              type="button"
              onClick={() => {
                hapticLight();
                onOpenServices();
              }}
              className="text-[12px] font-semibold text-[#0050CB] hover:underline"
            >
              Hammasi ({bots.length}/{user.limits.max_bots})
            </button>
          </div>
          <div className="flex flex-col gap-2.5">
            {bots.slice(0, 2).map((bot) => {
              const active = bot.is_active && !user.is_expired;
              return (
                <button
                  key={bot.id}
                  type="button"
                  onClick={() => {
                    hapticLight();
                    onOpenBot(bot);
                  }}
                  className="w-full text-left p-3.5 rounded-[20px] liquid-glass-card flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-[14px] bg-[#F2F3FF] text-[#0050CB] flex items-center justify-center shrink-0">
                      <Bot className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[13px] font-bold text-[#191B24] truncate">
                          @{bot.bot_username}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            active
                              ? 'bg-[#D1FAE5] text-[#065F46]'
                              : 'bg-[#ECEDFA] text-[#424656]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              active ? 'bg-[#059669]' : 'bg-[#727687]'
                            }`}
                          />
                          {active ? 'Faol' : "To'xtatilgan"}
                        </span>
                      </div>
                      <p className="text-[12px] text-[#424656] tabular-nums">
                        {bot.users_count} foydalanuvchi • {bot.buttons_count} tugma
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#424656] shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Minimalist Features Section */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
            Nega aynan UzHosting?
          </h2>
          <button
            type="button"
            onClick={() => {
              hapticLight();
              onOpenPlans();
            }}
            className="text-[13px] font-semibold text-[#0050CB] hover:underline"
          >
            Tariflar
          </button>
        </div>

        <div className="p-4 rounded-[20px] liquid-glass-card flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[14px] bg-[#F2F3FF] flex items-center justify-center shrink-0 text-[#0050CB]">
              <CloudUpload className="w-[18px] h-[18px]" />
            </div>
            <div className="flex flex-col gap-0.5">
              <h3 className="text-[15px] font-semibold text-[#191B24]">
                60 soniyada ishga tushirish
              </h3>
              <p className="text-[12px] leading-[17px] text-[#424656] text-pretty">
                Token yoki ZIP/PY faylni yuklang, botingiz darhol webhookga ulanadi.
              </p>
            </div>
          </div>

          <div className="h-px bg-[#C2C6D8]/40" />

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[14px] bg-[#F2F3FF] flex items-center justify-center shrink-0 text-[#0050CB]">
              <RefreshCw className="w-[18px] h-[18px]" />
            </div>
            <div className="flex flex-col gap-0.5">
              <h3 className="text-[15px] font-semibold text-[#191B24]">
                Avtomatik qayta yuklash
              </h3>
              <p className="text-[12px] leading-[17px] text-[#424656] text-pretty">
                Kutilmagan xatolik yuz bersa, tizim botingizni darhol tiklaydi.
              </p>
            </div>
          </div>

          <div className="h-px bg-[#C2C6D8]/40" />

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[14px] bg-[#F2F3FF] flex items-center justify-center shrink-0 text-[#0050CB]">
              <Terminal className="w-[18px] h-[18px]" />
            </div>
            <div className="flex flex-col gap-0.5">
              <h3 className="text-[15px] font-semibold text-[#191B24]">
                Jonli boshqaruv va rassilka
              </h3>
              <p className="text-[12px] leading-[17px] text-[#424656] text-pretty">
                Tugmalar, /start matni va obunachilarni telefoningizdan real vaqtda boshqaring.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
