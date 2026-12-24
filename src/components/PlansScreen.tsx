import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Loader2,
  RefreshCw,
  Send,
  Star,
  X,
} from 'lucide-react';
import type { BillingCycle, PaymentItem, UserProfile } from '../types';
import { api, ApiError, formatMoneyUz } from '../lib/api';
import { hapticError, hapticLight, hapticSuccess, openTelegramBotLink } from '../lib/telegram';

interface PlansScreenProps {
  user: UserProfile;
  masterBotUsername: string;
  paymentCard: string;
  isPreview: boolean;
  onPaymentCreated: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function PlansScreen({
  user,
  masterBotUsername,
  paymentCard,
  isPreview,
  onPaymentCreated,
  onToast,
}: PlansScreenProps) {
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [loadingPlan, setLoadingPlan] = useState<null | 'pro' | 'business'>(null);
  const [activePayment, setActivePayment] = useState<{
    payment: PaymentItem;
    card: string;
    instructions: string;
  } | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptSent, setReceiptSent] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activePayment) return;
    const updateTimer = () => {
      const diff = Math.floor(
        (new Date(activePayment.payment.expires_at).getTime() - Date.now()) / 1000
      );
      setRemainingSec(Math.max(0, diff));
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(id);
  }, [activePayment]);

  const checkStatusOnce = useCallback(
    async (silent = true) => {
      if (!activePayment || isPreview) return;
      if (!silent) setCheckingStatus(true);
      try {
        const res = await api.getPaymentStatus(activePayment.payment.id);
        const updated = res.payment;
        setActivePayment((prev) => (prev ? { ...prev, payment: updated } : null));
        if (updated.status === 'paid') {
          hapticSuccess();
          await onPaymentCreated();
          if (!silent) onToast('success', "To'lov tasdiqlandi! Tarifingiz faollashtirildi.");
        } else if (updated.status === 'rejected') {
          hapticError();
          await onPaymentCreated();
          onToast('error', "To'lov rad etildi.");
        } else if (!silent) {
          onToast('success', "Hozircha to'lov kutilmoqda...");
        }
      } catch {
        if (!silent) onToast('error', 'Holatni tekshirib bo‘lmadi.');
      } finally {
        if (!silent) setCheckingStatus(false);
      }
    },
    [activePayment, isPreview, onPaymentCreated, onToast]
  );

  // Avtomatik holatni tekshirish (har 4 soniyada)
  useEffect(() => {
    if (!activePayment || activePayment.payment.status !== 'pending' || isPreview) return;
    const id = window.setInterval(() => {
      checkStatusOnce(true);
    }, 4000);
    return () => window.clearInterval(id);
  }, [activePayment, isPreview, checkStatusOnce]);

  const handleSelectPlan = async (plan: 'pro' | 'business') => {
    hapticLight();
    if (isPreview) {
      onToast('error', "To'lov yaratish uchun ilovani Telegram Mini App ichida oching.");
      return;
    }

    setLoadingPlan(plan);
    setReceiptSent(false);
    try {
      const res = await api.createPayment(plan, cycle);
      setActivePayment({
        payment: res.payment,
        card: res.payment_card || paymentCard,
        instructions: res.instructions,
      });
      setReceiptSent(Boolean(res.payment.receipt_file_id));
      await onPaymentCreated();
      hapticSuccess();
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : "To'lov yaratishda xatolik.");
    } finally {
      setLoadingPlan(null);
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activePayment) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Iltimos, faqat rasm formatidagi chek (JPG, PNG) tanlang.');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onToast('error', 'Rasm hajmi 10 MB dan oshmasligi kerak.');
      e.target.value = '';
      return;
    }
    setUploadingReceipt(true);
    try {
      await api.uploadPaymentReceipt(activePayment.payment.id, file);
      setReceiptSent(true);
      hapticSuccess();
      onToast('success', 'Chek adminga yuborildi! Tez orada tasdiqlanadi.');
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Chekni yuborishda xatolik.');
    } finally {
      setUploadingReceipt(false);
      e.target.value = '';
    }
  };

  const handleCancelPayment = async () => {
    if (!activePayment) return;
    setCancelling(true);
    try {
      await api.cancelPayment(activePayment.payment.id);
      setActivePayment(null);
      await onPaymentCreated();
      onToast('success', "To'lov arizasi bekor qilindi.");
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Bekor qilib bo‘lmadi.');
    } finally {
      setCancelling(false);
    }
  };

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      hapticSuccess();
      onToast('success', `${label} nusxalandi.`);
    } catch {
      onToast('error', 'Nusxalab bo‘lmadi.');
    }
  };

  const minutes = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const seconds = String(remainingSec % 60).padStart(2, '0');

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_-2px_rgba(37,99,235,0.4)]">
            <Bot className="w-5 h-5" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-[#0F172A] leading-tight">
              Tariflar
            </h1>
            <p className="text-[11px] text-[#64748B]">Avtomatik va tezkor to&apos;lov</p>
          </div>
        </div>
      </header>

      {/* Oylik | Yillik Segmented Toggle */}
      <div
        role="group"
        aria-label="To'lov davri"
        className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]"
      >
        <button
          type="button"
          onClick={() => {
            hapticLight();
            setCycle('monthly');
          }}
          className={`h-10 rounded-xl text-[14px] font-semibold transition-colors ${
            cycle === 'monthly'
              ? 'bg-white text-[#0F172A] border border-[#E2E8F0] shadow-sm'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          Oylik
        </button>
        <button
          type="button"
          onClick={() => {
            hapticLight();
            setCycle('yearly');
          }}
          className={`h-10 rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
            cycle === 'yearly'
              ? 'bg-white text-[#0F172A] border border-[#E2E8F0] shadow-sm'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          <span>Yillik</span>
          <span className="px-1.5 py-0.5 rounded-full bg-[#FACC15] text-[#0F172A] text-[10px] font-bold leading-none">
            -17%
          </span>
        </button>
      </div>

      {/* Pro Card (Highlighted) */}
      <article className="bg-white border-2 border-[#2563EB] rounded-2xl p-5 flex flex-col gap-4 shadow-[0_8px_24px_-8px_rgba(37,99,235,0.18)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[18px] font-bold text-[#0F172A]">Pro</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FACC15] text-[#0F172A] text-[11px] font-bold">
                <Star className="w-3 h-3 fill-current" />
                Mashhur
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 mt-1.5">
              <span className="text-[26px] font-bold text-[#0F172A] tabular-nums tracking-tight">
                {cycle === 'monthly' ? '20 000' : '199 000'}
              </span>
              <span className="text-[13px] text-[#64748B]">
                so&apos;m / {cycle === 'monthly' ? '30 kun' : '365 kun'}
              </span>
            </div>
            {cycle === 'yearly' && (
              <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full bg-[#FEF9C3] text-[#854D0E] text-[11px] font-semibold">
                -17% • 2 oy bepul
              </span>
            )}
          </div>
          {user.effective_plan === 'pro' && !user.is_expired && (
            <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold shrink-0">
              Faol
            </span>
          )}
        </div>

        <ul className="flex flex-col gap-2 text-[14px] text-[#0F172A]">
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>5 tagacha ulangan bot</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>Har bir botda 30 ta tugma</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>Reklama yozuvlarisiz</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>Cheklanmagan rassilka</span>
          </li>
        </ul>

        <button
          type="button"
          disabled={loadingPlan !== null}
          onClick={() => handleSelectPlan('pro')}
          className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1D4ED8] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          {loadingPlan === 'pro' && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>Pro tarifini tanlash</span>
        </button>
      </article>

      {/* Biznes Card */}
      <article className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[18px] font-bold text-[#0F172A]">Biznes</h2>
              {cycle === 'yearly' && (
                <span className="px-2 py-0.5 rounded-full bg-[#FACC15] text-[#0F172A] text-[11px] font-bold">
                  2 oy bepul
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-1.5 mt-1.5">
              <span className="text-[26px] font-bold text-[#0F172A] tabular-nums tracking-tight">
                {cycle === 'monthly' ? '59 000' : '590 000'}
              </span>
              <span className="text-[13px] text-[#64748B]">
                so&apos;m / {cycle === 'monthly' ? '30 kun' : '365 kun'}
              </span>
            </div>
          </div>
          {user.effective_plan === 'business' && !user.is_expired && (
            <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold shrink-0">
              Faol
            </span>
          )}
        </div>

        <ul className="flex flex-col gap-2 text-[14px] text-[#0F172A]">
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>15 tagacha ulangan bot</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>Har bir botda 100 ta tugma</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>Reklamasiz va ustuvor yordam</span>
          </li>
        </ul>

        <button
          type="button"
          disabled={loadingPlan !== null}
          onClick={() => handleSelectPlan('business')}
          className="w-full h-11 rounded-2xl bg-white border border-[#E2E8F0] hover:bg-[#F1F5F9] disabled:opacity-60 text-[#0F172A] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          {loadingPlan === 'business' && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>Biznes tarifini tanlash</span>
        </button>
      </article>

      {/* Free Trial Summary Card */}
      <article className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-[#0F172A]">Free (Sinov tarifi)</h2>
          <span className="font-semibold text-[14px] text-[#0F172A] tabular-nums">
            0 so&apos;m • 7 kun
          </span>
        </div>
        <p className="text-[13px] text-[#64748B] leading-relaxed">
          1 ta bot • 5 ta tugma • haftasiga 1 marta rassilka • xabar tagida @{masterBotUsername} belgisi.
        </p>
      </article>

      {/* Payment Instruction Sheet */}
      {activePayment && (
        <div
          className="fixed inset-0 z-[70] bg-[#0F172A]/45 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => setActivePayment(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl border-t border-[#E2E8F0] px-5 pt-3 pb-8 flex flex-col gap-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#CBD5E1] mx-auto" />
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#0F172A]">
                {activePayment.payment.status === 'paid'
                  ? "To'lov tasdiqlandi!"
                  : "To'lovni yakunlash"}
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={() => setActivePayment(null)}
                className="w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activePayment.payment.status === 'paid' ? (
              <div className="bg-[#DCFCE7] border border-[#86EFAC] rounded-2xl p-6 flex flex-col items-center text-center gap-3">
                <CheckCircle2 className="w-12 h-12 text-[#16A34A]" />
                <div>
                  <p className="text-[16px] font-bold text-[#15803D]">
                    Tarif muvaffaqiyatli faollashtirildi!
                  </p>
                  <p className="text-[13px] text-[#166534] mt-1">
                    {formatMoneyUz(activePayment.payment.unique_amount)} to&apos;lovi qabul qilindi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePayment(null)}
                  className="w-full h-11 rounded-2xl bg-[#16A34A] text-white text-[14px] font-semibold mt-1"
                >
                  Ajoyib, davom etish
                </button>
              </div>
            ) : (
              <>
                <div className="bg-[#FEFCE8] border border-[#FACC15]/70 rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[12px] text-[#854D0E] font-medium">
                      O&apos;tkaziladigan aniq summa
                    </p>
                    <p className="text-[22px] font-bold text-[#0F172A] font-mono tabular-nums mt-0.5">
                      {formatMoneyUz(activePayment.payment.unique_amount)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(String(activePayment.payment.unique_amount), 'Summa')
                    }
                    className="h-9 px-3 rounded-xl bg-white border border-[#E2E8F0] text-[#0F172A] text-[12px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Nusxa</span>
                  </button>
                </div>

                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[12px] text-[#64748B]">Karta raqami</p>
                    <p className="font-mono text-[15px] font-semibold text-[#0F172A] tabular-nums mt-0.5 truncate">
                      {activePayment.card || 'Admin kartasi sozlanmagan'}
                    </p>
                  </div>
                  {activePayment.card && (
                    <button
                      type="button"
                      onClick={() => handleCopy(activePayment.card.replace(/\s+/g, ''), 'Karta')}
                      className="h-9 px-3 rounded-xl bg-white border border-[#E2E8F0] text-[#0F172A] text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Nusxa</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[13px] px-1">
                  <span className="text-[#64748B]">Ariza amal qilish vaqti</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      remainingSec < 120 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                    }`}
                  >
                    {remainingSec > 0 ? `${minutes}:${seconds}` : 'Muddati tugadi'}
                  </span>
                </div>

                <p className="text-[13px] text-[#64748B] leading-relaxed">
                  {activePayment.instructions}
                </p>

                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleReceiptUpload}
                  className="hidden"
                />

                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    disabled={uploadingReceipt || receiptSent}
                    onClick={() => receiptInputRef.current?.click()}
                    className={`w-full h-12 rounded-2xl text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      receiptSent
                        ? 'bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC]'
                        : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                    }`}
                  >
                    {uploadingReceipt ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Chek yuklanmoqda...</span>
                      </>
                    ) : receiptSent ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Chek adminga yuborildi (tekshirilmoqda)</span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="w-4 h-4" />
                        <span>Chek rasmini shu yerdan yuklash</span>
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={checkingStatus}
                      onClick={() => checkStatusOnce(false)}
                      className="h-11 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0F172A] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                      <span>Tekshirish</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openTelegramBotLink(masterBotUsername)}
                      className="h-11 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0F172A] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>Botga yuborish</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelPayment}
                    className="w-full h-10 rounded-xl text-[#64748B] hover:text-[#DC2626] text-[13px] font-medium transition-colors"
                  >
                    {cancelling ? 'Bekor qilinmoqda...' : 'Arizani bekor qilish'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
