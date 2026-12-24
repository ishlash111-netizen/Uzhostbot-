import { useRef, useState } from 'react';
import {
  Bot,
  ChevronRight,
  Plus,
  Upload,
  X,
  FileCode2,
  Loader2,
  AlertTriangle,
  Clock,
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
  onOpenBot: (bot: BotItem) => void;
  onOpenPlans: () => void;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const ALLOWED_EXT = ['.py', '.js', '.zip', '.txt', '.json'];
const MAX_SIZE_BYTES = 15 * 1024 * 1024;

export function BotsScreen({
  user,
  bots,
  botRequests,
  loading,
  isPreview,
  onOpenBot,
  onOpenPlans,
  onRefresh,
  onToast,
}: BotsScreenProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mode, setMode] = useState<'constructor' | 'file'>('constructor');

  // Tezkor konstruktor holati
  const [token, setToken] = useState('');
  const [startText, setStartText] = useState('Assalomu alaykum! Botimizga xush kelibsiz.');
  const [submittingBot, setSubmittingBot] = useState(false);

  // Fayl yuborish holati
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileNote, setFileNote] = useState('');
  const [submittingFile, setSubmittingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const planLabel =
    user.effective_plan === 'business'
      ? 'Biznes'
      : user.effective_plan === 'pro'
      ? 'Pro'
      : 'Free';

  const handleOpenAdd = (initialMode: 'constructor' | 'file') => {
    hapticLight();
    setMode(initialMode);
    setSheetOpen(true);
  };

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
      const res = await api.createBot(cleanToken, startText);
      hapticSuccess();
      setToken('');
      setStartText('Assalomu alaykum! Botimizga xush kelibsiz.');
      setSheetOpen(false);
      await onRefresh();
      onToast('success', `@${res.bot.bot_username} muvaffaqiyatli ulandi!`);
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

    const extIdx = file.name.lastIndexOf('.');
    const ext = extIdx !== -1 ? file.name.slice(extIdx).toLowerCase() : '';
    if (!ALLOWED_EXT.includes(ext)) {
      onToast('error', 'Ruxsat etilgan formatlar: .py, .js, .zip, .txt, .json');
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
      await api.submitBotFile(selectedFile, fileNote);
      hapticSuccess();
      setSelectedFile(null);
      setFileNote('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSheetOpen(false);
      await onRefresh();
      onToast('success', 'Faylingiz adminga muvaffaqiyatli yuborildi.');
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Fayl yuborishda xatolik yuz berdi.');
    } finally {
      setSubmittingFile(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_-2px_rgba(37,99,235,0.4)]">
            <Bot className="w-5 h-5" strokeWidth={2.2} />
          </div>
          <div>
            <span className="text-[20px] font-bold tracking-tight text-[#0F172A] block leading-tight">
              BotHost Uz
            </span>
            <span className="text-[11px] text-[#64748B] block">
              Telegram Bot Hosting
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => handleOpenAdd('file')}
          className="h-9 px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0F172A] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>Fayl yuborish</span>
        </button>
      </header>

      {/* Plan Status Strip */}
      <section aria-label="Tarif holati">
        {user.is_expired ? (
          <div className="bg-[#FEFCE8] border border-[#FACC15]/70 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#CA8A04] shrink-0" />
              <span className="text-[13px] font-medium text-[#0F172A] leading-snug">
                Sinov muddati tugadi, Pro tarifini tanlang
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenPlans}
              className="text-[12px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
            >
              Tariflar
            </button>
          </div>
        ) : (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="inline-block w-2.5 h-2.5 rounded-full bg-[#FACC15] ring-4 ring-[#FACC15]/20 shrink-0"
              />
              <span className="text-[14px] font-medium text-[#0F172A] tabular-nums truncate">
                {planLabel} • {user.days_left} kun qoldi
              </span>
            </div>
            {user.effective_plan !== 'business' && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="text-[12px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                {user.effective_plan === 'pro' ? 'Yangilash' : "Pro'ga o'tish"}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Connected Bots Section */}
      <section className="flex flex-col gap-3" aria-label="Ulangan botlar">
        <div className="flex items-center justify-between">
          <h1 className="text-[16px] font-semibold text-[#0F172A]">Botlarim</h1>
          <span className="text-[13px] text-[#64748B] tabular-nums">
            {bots.length} / {user.limits.max_bots} ta
          </span>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-[76px] rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] animate-pulse"
              />
            ))}
          </div>
        ) : bots.length === 0 ? (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-6 flex flex-col items-center text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#EEF0FF] text-[#2563EB] flex items-center justify-center">
              <Bot className="w-6 h-6" />
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="text-[15px] font-semibold text-[#0F172A]">
                Hozircha ulangan bot yo&apos;q
              </h2>
              <p className="text-[13px] text-[#64748B] leading-relaxed max-w-[260px]">
                @BotFather tokenini kiritib tezkor bot yarating yoki tayyor bot faylini yuboring.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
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
                  className="w-full text-left bg-white border border-[#E2E8F0] rounded-2xl p-3.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] active:scale-[0.99] transition-all shadow-[0_2px_8px_-4px_rgba(15,23,42,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-[14px] font-bold shrink-0 ${
                        active
                          ? 'bg-[#EEF0FF] text-[#2563EB]'
                          : 'bg-[#F1F5F9] text-[#64748B]'
                      }`}
                    >
                      {(bot.bot_name || bot.bot_username || 'B').slice(0, 1).toUpperCase()}
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[13px] font-semibold text-[#0F172A] truncate">
                          @{bot.bot_username}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                            active
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              active ? 'bg-[#16A34A] animate-pulse' : 'bg-[#64748B]'
                            }`}
                          />
                          {active ? 'Faol' : "To'xtatilgan"}
                        </span>
                      </div>
                      <p className="text-[12px] text-[#64748B] tabular-nums">
                        {bot.users_count} foydalanuvchi • {bot.buttons_count} tugma
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#64748B] shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Primary Action CTA */}
      <button
        type="button"
        onClick={() => handleOpenAdd('constructor')}
        className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1D4ED8] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
      >
        <Plus className="w-5 h-5" />
        <span>Yangi bot qo&apos;shish</span>
      </button>

      {/* Recent Bot File Requests */}
      {botRequests.length > 0 && (
        <section className="flex flex-col gap-3 pt-1" aria-label="Yuborilgan fayl arizalari">
          <h2 className="text-[15px] font-semibold text-[#0F172A]">
            Fayl arizalarim
          </h2>
          <div className="flex flex-col gap-2.5">
            {botRequests.map((req) => (
              <div
                key={req.id}
                className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white border border-[#E2E8F0] text-[#2563EB] flex items-center justify-center shrink-0">
                    <FileCode2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-[13px] font-medium text-[#0F172A] truncate">
                      {req.file_name}
                    </p>
                    <p className="text-[12px] text-[#64748B] tabular-nums inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDateUz(req.created_at)} • {formatFileSize(req.file_size)}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                    req.status === 'done'
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : req.status === 'reviewed'
                      ? 'bg-[#EEF0FF] text-[#2563EB]'
                      : 'bg-[#FACC15] text-[#0F172A]'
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

      {/* Add Bot / Submit File Bottom Sheet */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-[70] bg-[#0F172A]/45 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl border-t border-[#E2E8F0] px-5 pt-3 pb-8 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#CBD5E1] mx-auto" />
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#0F172A]">
                Yangi bot qo&apos;shish
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={() => setSheetOpen(false)}
                className="w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 2 Hosting Mode Segmented Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setMode('constructor')}
                className={`h-10 rounded-xl text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  mode === 'constructor'
                    ? 'bg-white text-[#2563EB] shadow-sm border border-[#E2E8F0]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Tezkor Konstruktor
              </button>
              <button
                type="button"
                onClick={() => setMode('file')}
                className={`h-10 rounded-xl text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  mode === 'file'
                    ? 'bg-white text-[#2563EB] shadow-sm border border-[#E2E8F0]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                Bot faylini yuborish
              </button>
            </div>

            {mode === 'constructor' ? (
              <form key="constructor-form" onSubmit={handleCreateBot} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="bot-token"
                    className="text-[13px] font-semibold text-[#0F172A]"
                  >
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
                    className="w-full h-11 px-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:border-transparent"
                  />
                  <span className="text-[12px] text-[#64748B]">
                    Token bazada AES-256-GCM usulida shifrlangan holda saqlanadi.
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="bot-start-text"
                    className="text-[13px] font-semibold text-[#0F172A]"
                  >
                    /start javob matni
                  </label>
                  <textarea
                    id="bot-start-text"
                    rows={3}
                    value={startText}
                    onChange={(e) => setStartText(e.target.value)}
                    placeholder="Assalomu alaykum! Botimizga xush kelibsiz."
                    className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:border-transparent resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingBot}
                  className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {submittingBot ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Ulanmoqda...</span>
                    </>
                  ) : (
                    <span>Botni ishga tushirish</span>
                  )}
                </button>
              </form>
            ) : (
              <form key="file-form" onSubmit={handleSubmitFile} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-[#0F172A]">
                    Tayyor bot fayli
                  </label>
                  <input
                    key="bot-file-input"
                    ref={fileInputRef}
                    type="file"
                    accept=".py,.js,.zip,.txt,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#F1F5F9] px-4 py-5 flex flex-col items-center justify-center gap-2 text-center transition-colors"
                  >
                    <Upload className="w-6 h-6 text-[#2563EB]" />
                    {selectedFile ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono text-[13px] font-medium text-[#0F172A] break-all">
                          {selectedFile.name}
                        </span>
                        <span className="text-[12px] text-[#64748B] tabular-nums">
                          {formatFileSize(selectedFile.size)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[14px] font-semibold text-[#0F172A]">
                          Faylni tanlash
                        </span>
                        <span className="text-[12px] text-[#64748B]">
                          .py, .js, .zip, .txt, .json • max 15 MB
                        </span>
                      </div>
                    )}
                  </button>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="file-note"
                    className="text-[13px] font-semibold text-[#0F172A]"
                  >
                    Shart / sharh yozish (ixtiyoriy)
                  </label>
                  <textarea
                    id="file-note"
                    rows={3}
                    value={fileNote}
                    onChange={(e) => setFileNote(e.target.value)}
                    placeholder="Masalan: kuniga 100 ta buyurtma bo'ladi, admin ID va tokenni qo'shib bering..."
                    maxLength={1000}
                    className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:border-transparent resize-none"
                  />
                </div>

                <p className="text-[12px] text-[#64748B] leading-relaxed">
                  Fayl server diskida saqlanmaydi — to&apos;g&apos;ridan-to&apos;g&apos;ri platforma administratoriga Telegram orqali yuboriladi.
                </p>

                <button
                  type="submit"
                  disabled={submittingFile}
                  className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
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
        </div>
      )}
    </div>
  );
}
