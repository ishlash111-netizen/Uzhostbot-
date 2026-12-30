import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Cloud,
  Eye,
  EyeOff,
  Plus,
  Upload,
  X,
  FileCode2,
  Loader2,
  AlertTriangle,
  Clock,
  Headphones,
  Rocket,
  Sparkles,
} from 'lucide-react';
import type { BotItem, BotRequestItem, UserProfile } from '../types';
import { api, ApiError, formatFileSize, formatDateUz } from '../lib/api';
import { hapticLight, hapticSuccess, hapticError } from '../lib/telegram';

interface BotsScreenProps {
  user: UserProfile;
  bots: BotItem[];
  botRequests: BotRequestItem[];
  loading: boolean;
  isPreview: boolean;
  sheetOpen: boolean;
  sheetMode: 'constructor' | 'file';
  onOpenSheet: (mode: 'constructor' | 'file') => void;
  onCloseSheet: () => void;
  onOpenBot: (bot: BotItem) => void;
  onOpenPlans: () => void;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const ALLOWED_EXT = ['.py', '.js', '.zip', '.txt', '.json'];
const MAX_SIZE_BYTES = 15 * 1024 * 1024;

const GUIDE_ITEMS = [
  {
    id: 'token',
    title: '1. @BotFather dan token olish',
    steps: [
      "Telegramda @BotFather botini oching va /newbot buyrug'ini yuboring.",
      "Botingiz uchun nom va oxiri 'bot' bilan tugaydigan username tanlang.",
      'Berilgan tokenni nusxalang va Konstruktorga joylang.',
    ],
  },
  {
    id: 'file',
    title: '2. Tayyor bot faylini yuklash',
    steps: [
      "'.py', '.js', '.zip', '.txt' yoki '.json' (max 15 MB) faylni tanlang.",
      'Kerak bo‘lsa talab yoki sharhlaringizni yozib yuboring.',
      'Administrator faylingizni ko‘rib chiqib, serverga joylaydi.',
    ],
  },
  {
    id: 'payment',
    title: "3. To'lov va avtomatik faollashtirish",
    steps: [
      'Tariflar bo‘limida Oylik yoki Yillik davrni tanlab to‘lov yarating.',
      'Aniq noyob summani kartaga o‘tkazing — SMS orqali avtomatik tasdiqlanadi.',
      'Yoki chek skrinshotini shu ilovaning o‘zidan yuklab yuboring.',
    ],
  },
];

export function BotsScreen({
  user,
  bots,
  botRequests,
  loading,
  isPreview,
  sheetOpen,
  sheetMode,
  onOpenSheet,
  onCloseSheet,
  onOpenBot,
  onOpenPlans,
  onRefresh,
  onToast,
}: BotsScreenProps) {
  // Tezkor konstruktor holati
  const [token, setToken] = useState('');
  const [startText, setStartText] = useState('Assalomu alaykum! Botimizga xush kelibsiz.');
  const [aiDescription, setAiDescription] = useState('');
  const [submittingBot, setSubmittingBot] = useState(false);

  // Fayl yuborish holati
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBotToken, setFileBotToken] = useState('');
  const [showFileToken, setShowFileToken] = useState(false);
  const [fileNote, setFileNote] = useState('');
  const [submittingFile, setSubmittingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [openGuideId, setOpenGuideId] = useState<string>('');

  const planLabel =
    user.effective_plan === 'business'
      ? 'Business'
      : user.effective_plan === 'pro'
      ? 'Pro'
      : 'Free';

  const handleCreateBot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      onToast('error', "Bot ulash uchun ilovani Telegram Mini App ichida oching.");
      return;
    }
    const cleanToken = token.trim();
    if (!cleanToken) {
      onToast('error', '@BotFather tokenini kiriting.');
      return;
    }

    setSubmittingBot(true);
    try {
      const res = await api.createBot(cleanToken, startText, aiDescription);
      hapticSuccess();
      setToken('');
      setStartText('Assalomu alaykum! Botimizga xush kelibsiz.');
      setAiDescription('');
      onCloseSheet();
      await onRefresh();
      if (res.ai_setup?.status === 'done') {
        onToast(
          'success',
          `@${res.bot.bot_username} ulandi va AI ${res.ai_setup.buttons_count} ta tugma yaratdi!`
        );
      } else if (res.ai_setup?.error) {
        onToast(
          'success',
          `@${res.bot.bot_username} ulandi! (AI: ${res.ai_setup.error})`
        );
      } else {
        onToast('success', `@${res.bot.bot_username} muvaffaqiyatli ulandi!`);
      }
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Bot ulashda xatolik yuz berdi.');
    } finally {
      setSubmittingBot(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const cleanName = String(file.name || '').trim();
    const extIdx = cleanName.lastIndexOf('.');
    const ext = extIdx !== -1 ? cleanName.slice(extIdx).toLowerCase() : '';
    if (!ALLOWED_EXT.includes(ext)) {
      onToast('error', `Ruxsat etilgan formatlar: .py, .js, .zip, .txt, .json (tanlandi: ${ext || "noma'lum"})`);
      e.target.value = '';
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      onToast('error', 'Fayl hajmi 15 MB dan oshmasligi kerak.');
      e.target.value = '';
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmitFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      onToast('error', "Fayl yuborish uchun ilovani Telegram Mini App ichida oching.");
      return;
    }
    if (!selectedFile) {
      onToast('error', 'Iltimos, avval bot faylini tanlang.');
      return;
    }

    setSubmittingFile(true);
    try {
      await api.submitBotFile(selectedFile, fileNote, fileBotToken);
      hapticSuccess();
      setSelectedFile(null);
      setFileBotToken('');
      setShowFileToken(false);
      setFileNote('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onCloseSheet();
      await onRefresh();
      onToast('success', 'Fayl va token administratorlarga yuborildi.');
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Fayl yuborishda xatolik yuz berdi.');
    } finally {
      setSubmittingFile(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col items-center text-center gap-1">
        <h1 className="font-headline text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#191B24]">
          Xizmatlar
        </h1>
        <p className="text-[14px] text-[#424656] text-pretty">
          Telegram botingiz uzluksiz ishlashi uchun bulutli yechimlar.
        </p>
      </section>

      {/* Plan Status Strip */}
      <section aria-label="Tarif holati">
        {user.is_expired ? (
          <div className="liquid-glass-card-warning rounded-[20px] px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
              <span className="text-[13px] font-medium text-[#78350F] leading-snug">
                Sinov muddati tugadi, Pro tarifini tanlang
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenPlans}
              className="text-[12px] font-semibold text-[#0050CB] hover:underline whitespace-nowrap shrink-0"
            >
              Tariflar
            </button>
          </div>
        ) : (
          <div className="liquid-glass-soft rounded-[20px] px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="inline-block w-2.5 h-2.5 rounded-full bg-[#059669] ring-4 ring-[#059669]/15 shrink-0"
              />
              <span className="text-[13px] font-semibold text-[#191B24] tabular-nums truncate">
                {planLabel} Tarif • {user.days_left} kun qoldi
              </span>
            </div>
            {user.effective_plan !== 'business' && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="text-[12px] font-semibold text-[#0050CB] hover:underline whitespace-nowrap shrink-0"
              >
                {user.effective_plan === 'pro' ? 'Yangilash' : "Pro'ga o'tish"}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Service 1: 24/7 Bot Hosting (exact design card) */}
      <article className="w-full p-5 rounded-[20px] liquid-glass-card flex flex-col gap-3">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[14px] bg-[#F2F3FF] flex items-center justify-center text-[#0050CB] shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
                24/7 Bot Hosting
              </h2>
              <span className="text-[12px] text-[#424656]">Python, Node.js, Go</span>
            </div>
          </div>
          <span className="font-mono text-[12px] font-bold text-[#0050CB] tabular-nums">
            99.98%
          </span>
        </header>
        <p className="text-[14px] text-[#424656] leading-[20px]">
          Tezkor konstruktor orqali botingizni 10 soniyada webhookga ulang yoki tayyor faylingizni yuklang.
        </p>
        <button
          type="button"
          onClick={() => {
            hapticLight();
            onOpenSheet('constructor');
          }}
          className="w-full h-11 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_8px_18px_-6px_rgba(0,80,203,0.4)] transition-colors"
        >
          <Rocket className="w-4 h-4" />
          <span>Yangi bot qo&apos;shish</span>
        </button>
      </article>

      {/* Service 2: Featured Free Migration / File Upload with Yellow Accent (exact design card) */}
      <article className="w-full p-5 rounded-[20px] liquid-glass-card-warning flex flex-col gap-3.5">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[14px] bg-[#FEF3C7] flex items-center justify-center text-[#78350F] shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
                Bepul ko&apos;chirish
              </h2>
              <span className="text-[12px] text-[#424656]">Texnik yordam &amp; Fayl yuklash</span>
            </div>
          </div>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#F59E0B] text-[#191B24] text-[12px] font-semibold shrink-0">
            Tavsiya
          </span>
        </header>
        <p className="text-[14px] text-[#424656] leading-[20px]">
          Mavjud bot faylingizni (.py, .js, .zip) yuboring — biz serverimizga uzilishlarsiz joylab beramiz.
        </p>
        <button
          type="button"
          onClick={() => {
            hapticLight();
            onOpenSheet('file');
          }}
          className="w-full h-11 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Upload className="w-4 h-4" />
          <span>Xizmatdan foydalanish</span>
        </button>
      </article>

      {/* Connected Bots Section */}
      <section className="flex flex-col gap-2.5 pt-1" aria-label="Ulangan botlar">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
            Botlarim
          </h2>
          <span className="font-mono text-[12px] text-[#424656] tabular-nums">
            {bots.length} / {user.limits.max_bots} ta
          </span>
        </div>

        {loading ? (
          <div className="h-[74px] rounded-[20px] liquid-glass-soft animate-pulse" />
        ) : bots.length === 0 ? (
          <div className="liquid-glass-card rounded-[20px] p-5 flex flex-col items-center text-center gap-2.5">
            <div className="w-11 h-11 rounded-[14px] bg-[#F2F3FF] text-[#0050CB] flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <p className="text-[14px] font-semibold text-[#191B24]">
              Hozircha ulangan bot yo&apos;q
            </p>
            <p className="text-[12px] text-[#424656] max-w-[260px]">
              Yuqoridagi tugma orqali birinchi botingizni 10 soniyada ishga tushiring.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {bots.map((bot) => {
              const active = bot.is_active && !user.is_expired;
              return (
                <button
                  key={bot.id}
                  type="button"
                  onClick={() => {
                    hapticLight();
                    onOpenBot(bot);
                  }}
                  className="w-full text-left liquid-glass-card rounded-[20px] p-3.5 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-[14px] flex items-center justify-center text-[15px] font-bold shrink-0 ${
                        active ? 'bg-[#0050CB] text-white' : 'bg-[#ECEDFA] text-[#424656]'
                      }`}
                    >
                      {(bot.bot_name || bot.bot_username || 'B').slice(0, 1).toUpperCase()}
                    </div>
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
                              active ? 'bg-[#059669] animate-pulse' : 'bg-[#727687]'
                            }`}
                          />
                          {active ? 'Faol' : "To'xtatilgan"}
                        </span>
                        {bot.ai_enabled && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF0FF] text-[#0050CB] shrink-0">
                            AI
                          </span>
                        )}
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
        )}
      </section>

      {/* Recent Bot File Requests */}
      {botRequests.length > 0 && (
        <section className="flex flex-col gap-2.5 pt-1" aria-label="Yuborilgan fayl arizalari">
          <h2 className="font-headline text-[16px] font-semibold text-[#191B24] px-0.5">
            Fayl arizalarim
          </h2>
          <div className="flex flex-col gap-2">
            {botRequests.map((req) => (
              <div
                key={req.id}
                className="liquid-glass-card rounded-[20px] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-[12px] bg-[#F2F3FF] text-[#0050CB] flex items-center justify-center shrink-0">
                    <FileCode2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-[13px] font-bold text-[#191B24] truncate">
                      {req.file_name}
                    </p>
                    <p className="text-[12px] text-[#424656] tabular-nums inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDateUz(req.created_at)} • {formatFileSize(req.file_size)}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    req.status === 'done'
                      ? 'bg-[#D1FAE5] text-[#065F46]'
                      : req.status === 'reviewed'
                      ? 'bg-[#EEF4FF] text-[#0050CB]'
                      : 'bg-[#FEF3C7] text-[#78350F]'
                  }`}
                >
                  {req.status === 'done'
                    ? 'Tayyor'
                    : req.status === 'reviewed'
                    ? "Ko'rilmoqda"
                    : 'Yangi'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Compact Guide Accordion */}
      <section className="flex flex-col gap-2 pt-1" aria-label="Qisqa qo'llanma">
        <h2 className="font-headline text-[16px] font-semibold text-[#191B24] px-0.5">
          Qisqa qo&apos;llanma
        </h2>
        <div className="flex flex-col gap-2">
          {GUIDE_ITEMS.map((item) => {
            const isOpen = openGuideId === item.id;
            return (
              <div
                key={item.id}
                className="liquid-glass-card rounded-[18px] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenGuideId(isOpen ? '' : item.id)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left"
                >
                  <span className="text-[14px] font-semibold text-[#191B24]">
                    {item.title}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#424656] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#0050CB]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 pb-3.5 pt-1 border-t border-[#C2C6D8]/35">
                    <ol className="flex flex-col gap-1.5 list-decimal list-inside text-[12px] text-[#424656] leading-relaxed">
                      {item.steps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Add Bot / Submit File Bottom Sheet */}
      {sheetOpen && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-[#191B24]/35 backdrop-blur-xs flex items-end justify-center mac-backdrop-enter"
            onClick={onCloseSheet}
          >
            <div
              className="w-full max-w-md bg-[#F4F8FF]/95 backdrop-blur-2xl rounded-t-3xl border-t border-white px-5 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col gap-4 max-h-[90vh] overflow-y-auto shadow-[0_-16px_40px_rgba(0,60,180,0.16)] mac-sheet-enter"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="w-10 h-1 rounded-full bg-[#C2C6D8] mx-auto" />
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-[#191B24]">
                Botni joylashtirish
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={onCloseSheet}
                className="w-9 h-9 rounded-full bg-white/80 border border-white flex items-center justify-center text-[#424656]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Mode Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-white/75 border border-white">
              <button
                type="button"
                onClick={() => onOpenSheet('constructor')}
                className={`h-9 rounded-full text-[13px] font-semibold transition-all whitespace-nowrap ${
                  sheetMode === 'constructor'
                    ? 'bg-[#0050CB] text-white liquid-glass-active-pill'
                    : 'text-[#424656]'
                }`}
              >
                Tezkor Konstruktor
              </button>
              <button
                type="button"
                onClick={() => onOpenSheet('file')}
                className={`h-9 rounded-full text-[13px] font-semibold transition-all whitespace-nowrap ${
                  sheetMode === 'file'
                    ? 'bg-[#0050CB] text-white liquid-glass-active-pill'
                    : 'text-[#424656]'
                }`}
              >
                Fayl yuborish
              </button>
            </div>

            {sheetMode === 'constructor' ? (
              <form key="constructor-form" onSubmit={handleCreateBot} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="bot-token" className="text-[13px] font-semibold text-[#191B24]">
                    @BotFather tokeni
                  </label>
                  <input
                    key="bot-token-input"
                    id="bot-token"
                    type="password"
                    value={token ?? ''}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="1234567890:AAH..."
                    autoComplete="off"
                    className="w-full h-11 px-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 font-mono text-[13px] text-[#191B24] placeholder:text-[#727687] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                  />
                  <span className="text-[12px] text-[#424656]">
                    Token bazada AES-256-GCM usulida shifrlanib saqlanadi.
                  </span>
                </div>

                <div className="rounded-[16px] bg-[#EEF4FF]/90 border border-[#0050CB]/25 p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="bot-ai-description"
                      className="text-[13px] font-bold text-[#0050CB] inline-flex items-center gap-1.5"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>AI bilan avtomatik sozlash</span>
                    </label>
                    <span className="text-[10px] font-semibold text-[#424656]">ixtiyoriy</span>
                  </div>
                  <p className="text-[12px] text-[#424656] leading-snug">
                    Botingiz nima haqida ekanini yozing — Groq AI <code>/start</code> matni, tugmalar va javoblarni o&apos;zi tuzadi.
                  </p>
                  <textarea
                    key="bot-ai-desc-input"
                    id="bot-ai-description"
                    rows={3}
                    value={aiDescription ?? ''}
                    onChange={(e) => setAiDescription(e.target.value)}
                    placeholder="Masalan: O'quv markazi boti. Ingliz tili 300 000 so'm, manzil Toshkent. Kurslar, Narxlar, Manzil tugmalari bo'lsin."
                    maxLength={1000}
                    className="w-full p-3 rounded-[12px] bg-white border border-[#C2C6D8]/70 text-[13px] text-[#191B24] placeholder:text-[#727687] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                  />
                </div>

                {!aiDescription.trim() && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="bot-start-text" className="text-[13px] font-semibold text-[#191B24]">
                      /start javob matni
                    </label>
                    <textarea
                      id="bot-start-text"
                      rows={2}
                      value={startText ?? ''}
                      onChange={(e) => setStartText(e.target.value)}
                      placeholder="Assalomu alaykum! Botimizga xush kelibsiz."
                      className="w-full p-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 text-[14px] text-[#191B24] placeholder:text-[#727687] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingBot}
                  className="w-full h-12 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {submittingBot ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{aiDescription.trim() ? 'Ulanib, AI sozlamoqda...' : 'Ulanmoqda...'}</span>
                    </>
                  ) : (
                    <>
                      {aiDescription.trim() ? <Sparkles className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      <span>
                        {aiDescription.trim() ? 'AI bilan ishga tushirish' : 'Botni ishga tushirish'}
                      </span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form key="file-form" onSubmit={handleSubmitFile} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#191B24]">
                    Tayyor bot fayli
                  </label>
                  <input
                    key="bot-file-input"
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full rounded-[16px] border border-dashed border-[#0050CB]/45 bg-white/75 hover:bg-white px-4 py-5 flex flex-col items-center justify-center gap-2 text-center transition-colors"
                  >
                    <Upload className="w-6 h-6 text-[#0050CB]" />
                    {selectedFile ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono text-[13px] font-bold text-[#191B24] break-all">
                          {selectedFile.name}
                        </span>
                        <span className="text-[12px] text-[#424656] tabular-nums">
                          {formatFileSize(selectedFile.size)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[14px] font-semibold text-[#191B24]">
                          Faylni tanlash
                        </span>
                        <span className="text-[12px] text-[#424656]">
                          .py, .js, .zip, .txt, .json • max 15 MB
                        </span>
                      </div>
                    )}
                  </button>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="file-bot-token" className="text-[13px] font-semibold text-[#191B24]">
                    Bot tokeni (@BotFather)
                  </label>
                  <div className="relative">
                    <input
                      key="file-bot-token-input"
                      id="file-bot-token"
                      type={showFileToken ? 'text' : 'password'}
                      value={fileBotToken ?? ''}
                      onChange={(e) => setFileBotToken(e.target.value)}
                      placeholder="1234567890:AAH... (ixtiyoriy)"
                      autoComplete="off"
                      className="w-full h-11 pl-3.5 pr-11 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 font-mono text-[13px] text-[#191B24] placeholder:text-[#727687] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                    />
                    <button
                      type="button"
                      aria-label={showFileToken ? 'Tokenni yashirish' : "Tokenni ko'rsatish"}
                      onClick={() => setShowFileToken((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-[#727687] hover:text-[#191B24]"
                    >
                      {showFileToken ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <span className="text-[12px] text-[#424656]">
                    Token fayl bilan birga to&apos;g&apos;ridan-to&apos;g&apos;ri adminga yuboriladi (bazaga saqlanmaydi).
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="file-note" className="text-[13px] font-semibold text-[#191B24]">
                    Shart / sharh yozish (ixtiyoriy)
                  </label>
                  <textarea
                    id="file-note"
                    rows={3}
                    value={fileNote ?? ''}
                    onChange={(e) => setFileNote(e.target.value)}
                    placeholder="Masalan: admin ID va qo'shimcha sozlamalarni qo'shib serverga qo'yib bering..."
                    maxLength={1000}
                    className="w-full p-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 text-[14px] text-[#191B24] placeholder:text-[#727687] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                  />
                </div>

                <p className="text-[12px] text-[#424656] leading-relaxed">
                  Fayl va token server diskida saqlanmaydi — faqat administratorga Telegram orqali yuboriladi.
                </p>

                <button
                  type="submit"
                  disabled={submittingFile}
                  className="w-full h-12 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 mac-press"
                >
                  {submittingFile ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Yuborilmoqda...</span>
                    </>
                  ) : (
                    <span>Arizani yuborish</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
