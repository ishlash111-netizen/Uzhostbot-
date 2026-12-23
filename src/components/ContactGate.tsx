import { useState } from 'react';
import { Bot, Loader2, Phone, ShieldCheck } from 'lucide-react';
import { openTelegramBotLink, requestTelegramContact } from '../lib/telegram';

interface ContactGateProps {
  masterBotUsername: string;
  onRegisteredCheck: () => Promise<boolean>;
  onError: (message: string) => void;
}

export function ContactGate({
  masterBotUsername,
  onRegisteredCheck,
  onError,
}: ContactGateProps) {
  const [waiting, setWaiting] = useState(false);

  const handleRequestContact = async () => {
    setWaiting(true);
    try {
      const result = await requestTelegramContact();
      if (!result.supported) {
        onError(
          `Kontakt ulashish faqat Telegram Mini App ichida ishlaydi. @${masterBotUsername} botiga o'tib /start bosing.`
        );
        setWaiting(false);
        return;
      }

      if (!result.sent) {
        setWaiting(false);
        return;
      }

      // Telegram kontaktni webhook orqali saqlashi uchun qisqa tekshiruv
      let registered = false;
      for (let i = 0; i < 10; i += 1) {
        await new Promise((r) => setTimeout(r, 1200));
        registered = await onRegisteredCheck();
        if (registered) break;
      }

      if (!registered) {
        onError("Kontakt yuborildi. Agar ochilmasa, sahifani yangilang.");
      }
    } catch {
      onError("Kontakt so'rashda xatolik yuz berdi.");
    } finally {
      setWaiting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-white flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm flex flex-col items-center text-center gap-7">
        <div className="w-16 h-16 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center shadow-[0_8px_24px_-6px_rgba(37,99,235,0.45)]">
          <Bot className="w-8 h-8" strokeWidth={2} />
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="text-[24px] font-bold tracking-tight text-[#0F172A]">
            BotHost Uz
          </h1>
          <p className="text-[14px] text-[#64748B] leading-relaxed">
            Ro&apos;yxatdan o&apos;tish va 7 kunlik bepul sinov muddatini ochish uchun telefon raqamingizni tasdiqlang.
          </p>
        </div>

        <div className="w-full flex flex-col gap-3">
          <button
            type="button"
            disabled={waiting}
            onClick={handleRequestContact}
            className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1D4ED8] disabled:opacity-70 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
          >
            {waiting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Tekshirilmoqda...</span>
              </>
            ) : (
              <>
                <Phone className="w-[18px] h-[18px]" />
                <span>Kontakt bilan ro&apos;yxatdan o&apos;tish</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => openTelegramBotLink(masterBotUsername)}
            className="w-full h-11 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0F172A] text-[14px] font-medium transition-colors"
          >
            @{masterBotUsername} botida ochish
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 text-[12px] text-[#64748B]">
          <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
          <span>Faqat sizning o&apos;z Telegram kontaktingiz qabul qilinadi</span>
        </div>
      </div>
    </div>
  );
}
