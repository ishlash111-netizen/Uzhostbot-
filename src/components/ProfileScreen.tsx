import { useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  ChevronRight,
  CreditCard,
  Headphones,
  ImagePlus,
  Loader2,
  LogOut,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Upload,
} from 'lucide-react';
import type { BotItem, PaymentItem, UserProfile } from '../types';
import { api, ApiError, formatDateUz, formatMoneyUz } from '../lib/api';
import {
  closeTelegramApp,
  hapticError,
  hapticLight,
  hapticSuccess,
  openTelegramBotLink,
} from '../lib/telegram';

interface ProfileScreenProps {
  user: UserProfile;
  bots: BotItem[];
  payments: PaymentItem[];
  masterBotUsername: string;
  isPreview: boolean;
  onOpenAdmin?: () => void;
  onOpenPlans: () => void;
  onOpenServices: () => void;
  onOpenBot: (bot: BotItem) => void;
  onBotUpdated: (bot: BotItem) => void;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UZ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function ProfileScreen({
  user,
  bots,
  payments,
  masterBotUsername,
  isPreview,
  onOpenAdmin,
  onOpenPlans,
  onOpenServices,
  onOpenBot,
  onBotUpdated,
  onRefresh,
  onToast,
}: ProfileScreenProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [refreshingBots, setRefreshingBots] = useState(false);
  const [togglingBotId, setTogglingBotId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeBotsCount = bots.filter((b) => b.is_active).length;
  const totalSubscribers = bots.reduce((sum, b) => sum + Number(b.users_count || 0), 0);
  const totalButtons = bots.reduce((sum, b) => sum + Number(b.buttons_count || 0), 0);

  const handleRefreshBots = async () => {
    hapticLight();
    setRefreshingBots(true);
    try {
      await onRefresh();
    } finally {
      setRefreshingBots(false);
    }
  };

  const handleToggleBot = async (bot: BotItem) => {
    hapticLight();
    if (isPreview) {
      onToast('error', "Botni boshqarish uchun ilovani Telegram ichida oching.");
      return;
    }
    setTogglingBotId(bot.id);
    try {
      const nextState = !bot.is_active;
      const res = await api.updateBot(bot.id, { is_active: nextState });
      onBotUpdated(res.bot);
      hapticSuccess();
      onToast(
        'success',
        nextState ? `@${bot.bot_username} yoqildi.` : `@${bot.bot_username} to'xtatildi.`
      );
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : "Holatni o'zgartirib bo'lmadi.");
    } finally {
      setTogglingBotId(null);
    }
  };

  const planName =
    user.effective_plan === 'business'
      ? 'Business Tarif'
      : user.effective_plan === 'pro'
      ? 'Pro Tarif'
      : 'Start Tarif';

  const pendingPayment = payments.find((p) => p.status === 'pending') || null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Faqat rasm formatidagi chek (PNG, JPG) qabul qilinadi.');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onToast('error', 'Rasm hajmi 10 MB dan oshmasligi kerak.');
      e.target.value = '';
      return;
    }
    setSelectedFile(file);
  };

  const handleUploadReceipt = async () => {
    if (!pendingPayment) {
      onToast('error', "Avval 'Tariflar' bo'limidan to'lov arizasini yarating.");
      onOpenPlans();
      return;
    }
    if (!selectedFile) {
      fileInputRef.current?.click();
      return;
    }

    setUploading(true);
    try {
      await api.uploadPaymentReceipt(pendingPayment.id, selectedFile);
      hapticSuccess();
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
      onToast('success', 'Chek administratorlarga yuborildi!');
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Chekni yuborishda xatolik.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-headline text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#191B24] text-center">
        Profil va hisob
      </h1>

      {/* User Identity Glass Card */}
      <article className="p-4 rounded-[20px] liquid-glass-card flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[#0050CB] text-white flex items-center justify-center font-headline text-[18px] font-bold shrink-0 shadow-sm">
            {getInitials(user.full_name)}
          </div>
          <div className="flex flex-col min-w-0">
            <h2 className="text-[16px] font-semibold text-[#191B24] truncate">
              {user.full_name}
            </h2>
            <span className="text-[12px] text-[#424656] truncate">
              {user.username ? `@${user.username}` : user.phone || 'Tasdiqlangan'}
            </span>
          </div>
        </div>
        <span className="font-mono text-[12px] text-[#424656] tabular-nums shrink-0">
          ID: {user.tg_user_id}
        </span>
      </article>

      {/* Admin Panel Shortcut (visible for all admins including 5830891629) */}
      {user.is_admin && onOpenAdmin && (
        <button
          type="button"
          onClick={() => {
            hapticLight();
            onOpenAdmin();
          }}
          className="w-full p-4 rounded-[20px] bg-gradient-to-r from-[#0050CB] to-[#0066FF] text-white flex items-center justify-between gap-3 shadow-[0_12px_28px_-8px_rgba(0,80,203,0.45)] active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-[14px] bg-white/18 inline-flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </span>
            <div className="text-left">
              <p className="text-[15px] font-bold">Admin Panel</p>
              <p className="text-[12px] text-white/80">
                To&apos;lovlar, botlar, foydalanuvchilar va xabarlar
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-white/80 shrink-0" />
        </button>
      )}

      {/* Active Plan & Status Card */}
      <article className="w-full p-5 rounded-[20px] liquid-glass-card flex flex-col gap-4">
        <header className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[#424656]">Joriy holat</span>
            <span className="font-mono text-[22px] font-bold text-[#191B24] tabular-nums leading-tight">
              {user.is_expired ? 'Muddati tugagan' : `${user.days_left} kun qoldi`}
            </span>
          </div>
          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold shrink-0 ${
              user.is_expired
                ? 'bg-[#FEF3C7] text-[#78350F]'
                : 'bg-[#D1FAE5] text-[#065F46]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                user.is_expired ? 'bg-[#F59E0B]' : 'bg-[#059669]'
              }`}
              aria-hidden="true"
            />
            <span>{planName}</span>
          </span>
        </header>

        <div className="p-3 rounded-[14px] bg-[#F2F3FF]/85 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#0050CB] shrink-0" />
            <span className="text-[12px] text-[#424656]">Amal qilish muddati</span>
          </div>
          <span className="font-mono text-[12px] font-bold text-[#191B24] tabular-nums">
            {user.plan_expires_at ? formatDateUz(user.plan_expires_at) : '—'}
          </span>
        </div>

        <footer className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              hapticLight();
              onOpenPlans();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] text-white text-[13px] font-semibold shadow-sm transition-colors"
          >
            <CreditCard className="w-4 h-4" />
            <span>To&apos;ldirish</span>
          </button>

          <button
            type="button"
            onClick={() => {
              hapticLight();
              onOpenPlans();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-[14px] bg-white/80 border border-[#C2C6D8]/70 text-[#0050CB] text-[13px] font-semibold hover:bg-white transition-colors"
          >
            <span>Tarifni o&apos;zgartirish</span>
          </button>
        </footer>
      </article>

      {/* Bot Monitoring & Quick Control */}
      <section className="flex flex-col gap-2.5" aria-label="Botlar nazorati">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
            Botlar nazorati
          </h2>
          <button
            type="button"
            disabled={refreshingBots}
            onClick={handleRefreshBots}
            className="h-8 px-3 rounded-full liquid-glass-soft text-[12px] font-semibold text-[#0050CB] inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingBots ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>

        <div className="p-4 rounded-[20px] liquid-glass-card flex flex-col gap-3.5">
          {/* Compact monitoring KPIs */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[14px] bg-[#F2F3FF]/85 p-2.5 text-center">
              <p className="font-mono text-[16px] font-bold text-[#191B24] tabular-nums">
                {activeBotsCount}
                <span className="text-[#727687] font-normal">/{bots.length}</span>
              </p>
              <p className="text-[11px] text-[#424656] mt-0.5">Faol botlar</p>
            </div>
            <div className="rounded-[14px] bg-[#F2F3FF]/85 p-2.5 text-center">
              <p className="font-mono text-[16px] font-bold text-[#0050CB] tabular-nums">
                {totalSubscribers}
              </p>
              <p className="text-[11px] text-[#424656] mt-0.5">Obunachi</p>
            </div>
            <div className="rounded-[14px] bg-[#F2F3FF]/85 p-2.5 text-center">
              <p className="font-mono text-[16px] font-bold text-[#191B24] tabular-nums">
                {totalButtons}
              </p>
              <p className="text-[11px] text-[#424656] mt-0.5">Tugmalar</p>
            </div>
          </div>

          {bots.length === 0 ? (
            <div className="py-3 flex flex-col items-center text-center gap-2.5">
              <p className="text-[13px] text-[#424656]">
                Hozircha ulangan botlar yo&apos;q.
              </p>
              <button
                type="button"
                onClick={() => {
                  hapticLight();
                  onOpenServices();
                }}
                className="h-10 px-4 rounded-[12px] bg-[#0050CB] hover:bg-[#0066FF] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Bot qo&apos;shish</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {bots.map((bot, idx) => (
                <div key={bot.id} className="flex flex-col gap-2.5">
                  {idx > 0 && <div className="h-px bg-[#C2C6D8]/40" />}
                  <div className="flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        hapticLight();
                        onOpenBot(bot);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <div
                        className={`w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 ${
                          bot.is_active
                            ? 'bg-[#D1FAE5] text-[#059669]'
                            : 'bg-[#FEF3C7] text-[#B45309]'
                        }`}
                      >
                        <Bot className="w-[18px] h-[18px]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[14px] font-semibold text-[#191B24] truncate">
                            {bot.bot_name || `@${bot.bot_username}`}
                          </span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              bot.is_active ? 'bg-[#059669]' : 'bg-[#F59E0B]'
                            }`}
                            aria-label={bot.is_active ? 'Faol' : "To'xtatilgan"}
                          />
                        </div>
                        <p className="text-[12px] text-[#424656] truncate tabular-nums">
                          @{bot.bot_username} • {bot.users_count || 0} obunachi
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={togglingBotId === bot.id}
                        onClick={() => handleToggleBot(bot)}
                        aria-label={bot.is_active ? "To'xtatish" : 'Yoqish'}
                        title={bot.is_active ? "To'xtatish" : 'Yoqish'}
                        className={`h-8 px-2.5 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-60 ${
                          bot.is_active
                            ? 'bg-[#FEF3C7] text-[#92400E] hover:bg-[#FDE68A]'
                            : 'bg-[#D1FAE5] text-[#065F46] hover:bg-[#A7F3D0]'
                        }`}
                      >
                        {togglingBotId === bot.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : bot.is_active ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>{bot.is_active ? 'Pauza' : 'Yoqish'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          hapticLight();
                          onOpenBot(bot);
                        }}
                        aria-label="Boshqarish"
                        className="w-8 h-8 rounded-[10px] bg-white/80 border border-[#C2C6D8]/60 text-[#424656] flex items-center justify-center hover:bg-white"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Contact Admin via Bot */}
      <button
        type="button"
        onClick={() => {
          hapticLight();
          const opened = openTelegramBotLink(masterBotUsername, 'support');
          if (!opened) {
            hapticError();
            onToast('error', "Bot username topilmadi. Keyinroq qayta urinib ko'ring.");
          }
        }}
        className="w-full p-4 rounded-[20px] liquid-glass-card flex items-center justify-between gap-3 hover:bg-white/90 mac-press"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-[14px] bg-[#EEF0FF] text-[#0050CB] inline-flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </span>
          <div className="text-left min-w-0">
            <p className="text-[15px] font-semibold text-[#191B24] truncate">
              Admin bilan bog&apos;lanish
            </p>
            <p className="text-[12px] text-[#424656] truncate">
              {masterBotUsername
                ? `@${masterBotUsername.replace(/^@+/, '')} orqali xabar yuboring`
                : "Bot orqali to'g'ridan-to'g'ri xabar yuboring"}
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#727687] shrink-0" />
      </button>

      {/* Payment Screenshot Upload (exact design card) */}
      <section className="flex flex-col gap-2.5">
        <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
          To&apos;lovni tasdiqlash
        </h2>
        <div className="p-4 rounded-[20px] liquid-glass-card flex flex-col gap-3">
          <label className="p-5 rounded-[14px] bg-[#F2F3FF]/65 border border-dashed border-[#0050CB]/45 hover:border-[#0050CB] transition-colors flex flex-col items-center justify-center gap-2 text-center cursor-pointer">
            <input
              key="profile-receipt-input"
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={handleFileChange}
            />
            <div className="w-11 h-11 rounded-full bg-white text-[#0050CB] flex items-center justify-center shadow-sm">
              <ImagePlus className="w-5 h-5" />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold text-[#191B24] break-all">
                {selectedFile ? selectedFile.name : 'Skrinshotni yuklang'}
              </span>
              <span className="text-[12px] text-[#424656]">
                {selectedFile
                  ? 'Yuklashga tayyor'
                  : pendingPayment
                  ? `Kutilayotgan: ${formatMoneyUz(pendingPayment.unique_amount)}`
                  : "To'lov cheki (PNG, JPG • 10 MB gacha)"}
              </span>
            </div>
          </label>

          <button
            type="button"
            disabled={uploading}
            onClick={handleUploadReceipt}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[14px] font-semibold shadow-sm transition-colors"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>{uploading ? 'Yuborilmoqda...' : 'Chekni yuborish'}</span>
          </button>
        </div>
      </section>

      {/* Payment History */}
      <section className="flex flex-col gap-2.5" aria-label="To'lovlar tarixi">
        <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
          To&apos;lovlar tarixi
        </h2>
        <div className="p-4 rounded-[20px] liquid-glass-card flex flex-col gap-3">
          {payments.length === 0 ? (
            <p className="text-[13px] text-[#424656] text-center py-4">
              Hozircha to&apos;lovlar tarixi bo&apos;sh.
            </p>
          ) : (
            payments.map((payment, index) => {
              const title =
                payment.plan === 'business' ? 'Business Tarif' : 'Pro Tarif';
              const cycle = payment.billing_cycle === 'yearly' ? 'Yillik' : 'Oylik';

              let statusText = 'Kutilmoqda';
              let statusClass = 'text-[#B45309]';
              if (payment.status === 'paid') {
                statusText = 'Tasdiqlangan';
                statusClass = 'text-[#065F46]';
              } else if (payment.status === 'rejected') {
                statusText = 'Rad etilgan';
                statusClass = 'text-[#BA1A1A]';
              } else if (payment.status === 'expired') {
                statusText = 'Muddati tugagan';
                statusClass = 'text-[#727687]';
              }

              return (
                <div key={payment.id} className="flex flex-col gap-3">
                  {index > 0 && <div className="h-px bg-[#C2C6D8]/40" />}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col min-w-0">
                      <span className="text-[14px] font-semibold text-[#191B24] truncate">
                        {title} ({cycle})
                      </span>
                      <span className="text-[12px] text-[#424656] tabular-nums">
                        {formatDateUz(payment.created_at)} •{' '}
                        <span className={`font-semibold ${statusClass}`}>{statusText}</span>
                      </span>
                    </div>
                    <span className="font-mono text-[13px] font-bold text-[#191B24] tabular-nums shrink-0">
                      {formatMoneyUz(payment.unique_amount)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Exit Mini App Action */}
      <button
        type="button"
        onClick={() => {
          hapticLight();
          closeTelegramApp();
        }}
        className="w-full p-4 rounded-[20px] liquid-glass-card flex items-center justify-between text-[#BA1A1A] hover:bg-white/90 transition-colors"
      >
        <span className="text-[14px] font-semibold">Ilovadan chiqish</span>
        <LogOut className="w-[18px] h-[18px]" />
      </button>
    </div>
  );
}
