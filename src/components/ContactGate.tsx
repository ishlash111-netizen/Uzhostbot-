import { useState } from 'react';
import { Loader2, Phone, ShieldCheck } from 'lucide-react';
import { openTelegramBotLink, requestTelegramContact } from '../lib/telegram';
import { AmbientGlassBackground, BrandLogo } from './BrandLogo';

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
          masterBotUsername
            ? `Kontakt ulashish faqat Telegram Mini App ichida ishlaydi. @${masterBotUsername} botiga o'tib /start bosing.`
            : "Kontakt ulashish faqat Telegram Mini App ichida ishlaydi."
        );
        setWaiting(false);
        return;
      }

      if (!result.sent) {
        setWaiting(false);
        return;
      }

      let registered = false;
      for (let i = 0; i < 10; i += 1) {
        await new Promise((r) => setTimeout(r, 1200));
        registered = await onRegisteredCheck();
        if (registered) break;
      }

      if (!registered) {
        onError('Kontakt yuborildi. Agar ochilmasa, sahifani yangilang.');
      }
    } catch {
      onError("Kontakt so'rashda xatolik yuz berdi.");
    } finally {
      setWaiting(false);
    }
  };

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-[#F4F8FF] flex items-center justify-center px-5 py-10">
      <AmbientGlassBackground />
      <div className="relative z-10 w-full max-w-sm liquid-glass-card rounded-[24px] p-6 flex flex-col items-center text-center gap-6">
        <BrandLogo className="w-16 h-16" />

        <div className="flex flex-col gap-2">
          <h1 className="font-headline text-[26px] font-bold tracking-tight text-[#191B24]">
            UzHosting
          </h1>
          <p className="text-[14px] text-[#424656] leading-relaxed">
            Ro&apos;yxatdan o&apos;tish va 7 kunlik bepul sinov muddatini ochish uchun telefon raqamingizni tasdiqlang.
          </p>
        </div>

        <div className="w-full flex flex-col gap-3">
          <button
            type="button"
            disabled={waiting}
            onClick={handleRequestContact}
            className="w-full h-12 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-70 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_-6px_rgba(0,80,203,0.45)] transition-colors"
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

          {masterBotUsername && (
            <button
              type="button"
              onClick={() => openTelegramBotLink(masterBotUsername)}
              className="w-full h-11 rounded-[14px] bg-white/80 border border-[#C2C6D8]/70 hover:bg-white text-[#191B24] text-[14px] font-medium transition-colors"
            >
              @{masterBotUsername} botida ochish
            </button>
          )}
        </div>

        <div className="inline-flex items-center gap-1.5 text-[12px] text-[#424656]">
          <ShieldCheck className="w-4 h-4 text-[#0050CB] shrink-0" />
          <span>Faqat sizning o&apos;z Telegram kontaktingiz qabul qilinadi</span>
        </div>
      </div>
    </div>
  );
}
