import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  ChevronDown,
  Loader2,
  Send,
  Sparkles,
  X,
  CheckCircle2,
} from 'lucide-react';
import { getTelegramWebApp, hapticError, hapticLight, hapticSuccess, initTelegramApp } from '../lib/telegram';
import { AmbientGlassBackground } from './BrandLogo';

interface MiniAppItem {
  title: string;
  price?: string;
  description?: string;
}

interface MiniAppData {
  bot: {
    id: string;
    bot_username: string;
    bot_name: string;
    start_text: string;
    ai_enabled: boolean;
  };
  miniapp: {
    title: string;
    subtitle: string;
    accent_color: string;
    cta_text: string;
    items: MiniAppItem[];
  };
  buttons: Array<{
    id: string;
    label: string;
    reply_text: string;
  }>;
}

export function BotMiniAppView({ botId }: { botId: string }) {
  const [data, setData] = useState<MiniAppData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openBtnId, setOpenBtnId] = useState<string>('');

  const [orderOpen, setOrderOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<string>('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentOk, setSentOk] = useState(false);

  useEffect(() => {
    initTelegramApp();
    const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
    if (tgUser?.first_name) {
      setName([tgUser.first_name, tgUser.last_name].filter(Boolean).join(' '));
    }

    fetch(`/api/app/bots?action=miniapp&id=${encodeURIComponent(botId)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Mini ilovani yuklab bo'lmadi");
        setData(json as MiniAppData);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Xatolik yuz berdi");
      })
      .finally(() => setLoading(false));
  }, [botId]);

  const handleOpenOrder = (itemTitle = '') => {
    hapticLight();
    setSelectedItem(itemTitle);
    setSentOk(false);
    setOrderOpen(true);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() && !phone.trim() && !message.trim()) {
      hapticError();
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/app/bots?action=miniapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bot_id: botId,
          name: name.trim(),
          phone: phone.trim(),
          item_title: selectedItem,
          message: message.trim(),
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.error || "So'rov yuborilmadi");
      }
      hapticSuccess();
      setSentOk(true);
      setMessage('');
    } catch {
      hapticError();
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full relative overflow-hidden bg-[#F4F8FF] flex items-center justify-center">
        <AmbientGlassBackground />
        <Loader2 className="relative z-10 w-8 h-8 animate-spin text-[#0050CB]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen w-full relative overflow-hidden bg-[#F4F8FF] flex items-center justify-center px-5">
        <AmbientGlassBackground />
        <div className="relative z-10 max-w-sm w-full liquid-glass-card rounded-[24px] p-6 text-center flex flex-col items-center gap-3">
          <Bot className="w-10 h-10 text-[#0050CB]" />
          <h1 className="font-headline text-[18px] font-bold text-[#191B24]">Mini ilova mavjud emas</h1>
          <p className="text-[13px] text-[#424656]">{error || 'Bot topilmadi.'}</p>
        </div>
      </div>
    );
  }

  const accent = /^#[0-9a-fA-F]{6}$/.test(data.miniapp.accent_color || '')
    ? data.miniapp.accent_color
    : '#0050CB';

  return (
    <div className="min-h-screen w-full relative overflow-x-hidden bg-[#F4F8FF] text-[#191B24]">
      <AmbientGlassBackground />

      <main className="relative z-10 max-w-md mx-auto px-4 pt-5 pb-12 flex flex-col gap-4 mac-page-enter">
        {/* Hero Card */}
        <section className="liquid-glass-card-featured rounded-[24px] p-5 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-12 h-12 rounded-[16px] text-white flex items-center justify-center font-bold text-[18px] shrink-0 shadow-sm"
                style={{ backgroundColor: accent }}
              >
                {(data.miniapp.title || data.bot.bot_name || 'B').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h1 className="font-headline text-[20px] font-bold leading-tight text-[#191B24] truncate">
                  {data.miniapp.title}
                </h1>
                <p className="font-mono text-[12px] text-[#424656] truncate">
                  @{data.bot.bot_username}
                </p>
              </div>
            </div>
            {data.bot.ai_enabled && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF4FF] text-[#0050CB] shrink-0">
                <Sparkles className="w-3 h-3" />
                AI
              </span>
            )}
          </div>

          <p className="text-[14px] text-[#424656] leading-relaxed whitespace-pre-line">
            {data.miniapp.subtitle || data.bot.start_text}
          </p>

          <button
            type="button"
            onClick={() => handleOpenOrder('')}
            className="w-full h-11 rounded-[14px] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 mac-press shadow-sm"
            style={{ backgroundColor: accent }}
          >
            <span>{data.miniapp.cta_text || "So'rov qoldirish"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>

        {/* Catalog / Services generated by Groq */}
        {data.miniapp.items && data.miniapp.items.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="font-headline text-[16px] font-semibold text-[#191B24] px-0.5">
              Xizmatlar va takliflar
            </h2>
            <div className="flex flex-col gap-2.5">
              {data.miniapp.items.map((item, idx) => (
                <button
                  key={`${item.title}-${idx}`}
                  type="button"
                  onClick={() => handleOpenOrder(item.title)}
                  className="w-full text-left liquid-glass-card rounded-[18px] p-4 flex items-center justify-between gap-3 mac-press"
                >
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <span className="text-[15px] font-semibold text-[#191B24] truncate">
                      {item.title}
                    </span>
                    {item.description && (
                      <span className="text-[12px] text-[#424656] line-clamp-2">
                        {item.description}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {item.price && (
                      <span
                        className="text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-white/90 border border-[#C2C6D8]/60 tabular-nums"
                        style={{ color: accent }}
                      >
                        {item.price}
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-[#424656] inline-flex items-center gap-0.5">
                      Tanlash <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Info Accordion from Bot Buttons */}
        {data.buttons && data.buttons.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="font-headline text-[16px] font-semibold text-[#191B24] px-0.5">
              Ma&apos;lumotlar
            </h2>
            {data.buttons.map((b) => {
              const isOpen = openBtnId === b.id;
              return (
                <div key={b.id} className="liquid-glass-card rounded-[18px] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenBtnId(isOpen ? '' : b.id)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
                  >
                    <span className="text-[14px] font-semibold text-[#191B24]">{b.label}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#424656] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3.5 pt-1 border-t border-[#C2C6D8]/35 text-[13px] text-[#424656] whitespace-pre-line leading-relaxed">
                      {b.reply_text}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}
      </main>

      {/* Order / Inquiry Sheet */}
      {orderOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#191B24]/45 backdrop-blur-xs flex items-end justify-center mac-backdrop-enter"
          onClick={() => setOrderOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#F4F8FF]/98 backdrop-blur-2xl rounded-t-3xl border-t border-white px-5 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col gap-4 mac-sheet-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#C2C6D8] mx-auto" />
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-[#191B24]">
                {selectedItem ? selectedItem : data.miniapp.cta_text || "So'rov qoldirish"}
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={() => setOrderOpen(false)}
                className="w-9 h-9 rounded-full bg-white/80 flex items-center justify-center text-[#424656]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sentOk ? (
              <div className="py-6 flex flex-col items-center text-center gap-3">
                <CheckCircle2 className="w-12 h-12 text-[#059669]" />
                <p className="text-[15px] font-bold text-[#191B24]">So&apos;rovingiz yuborildi!</p>
                <p className="text-[13px] text-[#424656]">Tez orada siz bilan bog&apos;lanishadi.</p>
                <button
                  type="button"
                  onClick={() => setOrderOpen(false)}
                  className="mt-2 h-11 px-6 rounded-[14px] text-white text-[14px] font-semibold"
                  style={{ backgroundColor: accent }}
                >
                  Yopish
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitOrder} className="flex flex-col gap-3">
                <input
                  type="text"
                  placeholder="Ismingiz"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-[14px] bg-white border border-[#C2C6D8]/70 text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                />
                <input
                  type="tel"
                  placeholder="Telefon raqamingiz (+998...)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-[14px] bg-white border border-[#C2C6D8]/70 text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                />
                <textarea
                  rows={3}
                  placeholder="Savol yoki izoh (ixtiyoriy)..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full p-3.5 rounded-[14px] bg-white border border-[#C2C6D8]/70 text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full h-12 rounded-[14px] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  style={{ backgroundColor: accent }}
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>Yuborish</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
