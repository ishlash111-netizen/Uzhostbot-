import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Loader2,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import type { BillingCycle, PaymentItem, UserProfile } from '../types';
import { api, ApiError, formatMoneyUz } from '../lib/api';
import { hapticError, hapticLight, hapticSuccess, openTelegramBotLink } from '../lib/telegram';

interface PlanPricePair {
  monthlyPrice: number;
  yearlyPrice: number;
}

interface PlansScreenProps {
  user: UserProfile;
  masterBotUsername: string;
  paymentCard: string;
  cardHolder?: string;
  planPrices: {
    pro: PlanPricePair;
    business: PlanPricePair;
  };
  isPreview: boolean;
  onSheetOpenChange?: (open: boolean) => void;
  onPaymentCreated: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function PlansScreen({
  user,
  masterBotUsername,
  paymentCard,
  cardHolder = '',
  planPrices,
  isPreview,
  onSheetOpenChange,
  onPaymentCreated,
  onToast,
}: PlansScreenProps) {
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [loadingPlan, setLoadingPlan] = useState<null | 'pro' | 'business'>(null);
  const [activePayment, setActivePayment] = useState<{
    payment: PaymentItem;
    card: string;
    cardHolder: string;
    instructions: string;
  } | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptSent, setReceiptSent] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onSheetOpenChange?.(Boolean(activePayment));
    return () => {
      onSheetOpenChange?.(false);
    };
  }, [activePayment, onSheetOpenChange]);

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
        if (!silent) onToast('error', "Holatni tekshirib bo'lmadi.");
      } finally {
        if (!silent) setCheckingStatus(false);
      }
    },
    [activePayment, isPreview, onPaymentCreated, onToast]
  );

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
        cardHolder: res.card_holder ?? cardHolder,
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
      onToast('success', 'Chek administratorlarga yuborildi! Tez orada tasdiqlanadi.');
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
      onToast('error', err instanceof ApiError ? err.message : "Bekor qilib bo'lmadi.");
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
      onToast('error', "Nusxalab bo'lmadi.");
    }
  };

  const minutes = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const seconds = String(remainingSec % 60).padStart(2, '0');
  const formatAmountNum = (num: number) =>
    Math.round(num || 0)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const proDiscountPct =
    planPrices.pro.monthlyPrice > 0
      ? Math.max(
          0,
          Math.round((1 - planPrices.pro.yearlyPrice / (planPrices.pro.monthlyPrice * 12)) * 100)
        )
      : 0;

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col items-center text-center gap-1">
        <h1 className="font-headline text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#191B24]">
          Tariflar
        </h1>
        <p className="text-[14px] text-[#424656] text-pretty">
          Loyihangiz yuklamasiga mos quvvatni tanlang.
        </p>
      </section>

      {/* Billing Period Switch */}
      <div
        role="group"
        aria-label="To'lov davri"
        className="p-1 rounded-full bg-white/75 backdrop-blur-xl border border-white/90 grid grid-cols-2 gap-1 shadow-[0_8px_24px_-10px_rgba(0,80,203,0.1)]"
      >
        <button
          type="button"
          onClick={() => {
            hapticLight();
            setCycle('monthly');
          }}
          className={`py-2 px-3 rounded-full text-[13px] font-semibold transition-all ${
            cycle === 'monthly'
              ? 'bg-[#0050CB] text-white liquid-glass-active-pill'
              : 'text-[#424656] hover:text-[#191B24]'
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
          className={`py-2 px-3 rounded-full text-[13px] font-semibold transition-all ${
            cycle === 'yearly'
              ? 'bg-[#0050CB] text-white liquid-glass-active-pill'
              : 'text-[#424656] hover:text-[#191B24]'
          }`}
        >
          {proDiscountPct > 0 ? `Yillik (-${proDiscountPct}%)` : 'Yillik'}
        </button>
      </div>

      <div className="flex flex-col gap-4">
        {/* Start / Free Plan */}
        <article className="w-full p-5 rounded-[20px] liquid-glass-card flex flex-col gap-4">
          <header className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
                  Start
                </h2>
                {user.effective_plan === 'free' && !user.is_expired && (
                  <span className="px-2 py-0.5 rounded-full bg-[#D1FAE5] text-[#065F46] text-[11px] font-semibold">
                    Faol
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#424656]">Sinov va kichik botlar uchun</p>
            </div>
            <div className="text-right">
              <span className="font-mono text-[20px] font-bold text-[#191B24] tabular-nums">
                0
              </span>
              <span className="block text-[12px] text-[#424656]">so&apos;m • 7 kun</span>
            </div>
          </header>

          <ul className="flex flex-col gap-2 text-[14px] text-[#424656]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0050CB] shrink-0" />
              <span>1 ta faol Telegram bot • 5 ta tugma</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0050CB] shrink-0" />
              <span>
                Haftasiga 1 marta rassilka
                {masterBotUsername ? ` (@${masterBotUsername})` : ''}
              </span>
            </li>
          </ul>

          <div className="w-full h-11 rounded-[14px] bg-white/75 border border-[#C2C6D8]/60 text-[#0050CB] text-[14px] font-semibold inline-flex items-center justify-center">
            {user.effective_plan === 'free' && !user.is_expired
              ? `Hozirgi tarif (${user.days_left} kun qoldi)`
              : 'Bepul sinov tarifi'}
          </div>
        </article>

        {/* Pro Plan (Featured) */}
        <article className="w-full p-5 rounded-[20px] liquid-glass-card-featured flex flex-col gap-4">
          <header className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
                  Pro
                </h2>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F59E0B] text-[#191B24] text-[12px] font-semibold">
                  Ommabop
                </span>
                {user.effective_plan === 'pro' && !user.is_expired && (
                  <span className="px-2 py-0.5 rounded-full bg-[#D1FAE5] text-[#065F46] text-[11px] font-semibold">
                    Faol
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#424656]">Faol do&apos;kon va xizmat botlari uchun</p>
            </div>
            <div className="text-right">
              <span className="font-mono text-[20px] font-bold text-[#0050CB] tabular-nums">
                {formatAmountNum(
                  cycle === 'monthly' ? planPrices.pro.monthlyPrice : planPrices.pro.yearlyPrice
                )}
              </span>
              <span className="block text-[12px] text-[#424656]">
                so&apos;m / {cycle === 'monthly' ? 'oy' : 'yil'}
              </span>
            </div>
          </header>

          <ul className="flex flex-col gap-2 text-[14px] text-[#191B24]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0050CB] shrink-0" />
              <span>5 tagacha faol Telegram bot</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0050CB] shrink-0" />
              <span>Har bir botda 30 ta tugma</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0050CB] shrink-0" />
              <span>Reklamasiz va cheklanmagan rassilka</span>
            </li>
          </ul>

          <button
            type="button"
            disabled={loadingPlan !== null}
            onClick={() => handleSelectPlan('pro')}
            className="w-full h-12 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_-6px_rgba(0,80,203,0.45)] transition-colors"
          >
            {loadingPlan === 'pro' && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Pro ni tanlash</span>
          </button>
        </article>

        {/* Business Plan */}
        <article className="w-full p-5 rounded-[20px] liquid-glass-card flex flex-col gap-4">
          <header className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-[18px] font-semibold text-[#191B24]">
                  Business
                </h2>
                {user.effective_plan === 'business' && !user.is_expired && (
                  <span className="px-2 py-0.5 rounded-full bg-[#D1FAE5] text-[#065F46] text-[11px] font-semibold">
                    Faol
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#424656]">Katta yuklamali loyihalar uchun</p>
            </div>
            <div className="text-right">
              <span className="font-mono text-[20px] font-bold text-[#191B24] tabular-nums">
                {formatAmountNum(
                  cycle === 'monthly'
                    ? planPrices.business.monthlyPrice
                    : planPrices.business.yearlyPrice
                )}
              </span>
              <span className="block text-[12px] text-[#424656]">
                so&apos;m / {cycle === 'monthly' ? 'oy' : 'yil'}
              </span>
            </div>
          </header>

          <ul className="flex flex-col gap-2 text-[14px] text-[#424656]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0050CB] shrink-0" />
              <span>15 tagacha faol Telegram bot</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0050CB] shrink-0" />
              <span>100 ta tugma, reklamasiz va ustuvor yordam</span>
            </li>
          </ul>

          <button
            type="button"
            disabled={loadingPlan !== null}
            onClick={() => handleSelectPlan('business')}
            className="w-full h-12 rounded-[14px] bg-white/80 hover:bg-white border border-[#C2C6D8]/70 disabled:opacity-60 text-[#0050CB] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            {loadingPlan === 'business' && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Business ni tanlash</span>
          </button>
        </article>
      </div>

      {/* Payment Instruction Sheet */}
      {activePayment && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-[#191B24]/35 backdrop-blur-xs flex items-end justify-center mac-backdrop-enter"
            onClick={() => setActivePayment(null)}
          >
            <div
              className="w-full max-w-md bg-[#F4F8FF]/95 backdrop-blur-2xl rounded-t-3xl border-t border-white px-5 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col gap-4 max-h-[92vh] overflow-y-auto shadow-[0_-16px_40px_rgba(0,60,180,0.16)] mac-sheet-enter"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="w-10 h-1 rounded-full bg-[#C2C6D8] mx-auto" />
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-[#191B24]">
                {activePayment.payment.status === 'paid'
                  ? "To'lov tasdiqlandi!"
                  : "To'lovni yakunlash"}
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={() => setActivePayment(null)}
                className="w-9 h-9 rounded-full bg-white/80 border border-white flex items-center justify-center text-[#424656]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activePayment.payment.status === 'paid' ? (
              <div className="bg-[#D1FAE5] border border-[#059669]/25 rounded-[20px] p-6 flex flex-col items-center text-center gap-3">
                <CheckCircle2 className="w-12 h-12 text-[#059669]" />
                <div>
                  <p className="text-[16px] font-bold text-[#065F46]">
                    Tarif muvaffaqiyatli faollashtirildi!
                  </p>
                  <p className="text-[13px] text-[#065F46]/80 mt-1">
                    {formatMoneyUz(activePayment.payment.unique_amount)} to&apos;lovi qabul qilindi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePayment(null)}
                  className="w-full h-11 rounded-[14px] bg-[#059669] text-white text-[14px] font-semibold mt-1"
                >
                  Ajoyib, davom etish
                </button>
              </div>
            ) : (
              <>
                <div className="liquid-glass-card-warning rounded-[20px] p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[12px] text-[#78350F] font-semibold">
                      O&apos;tkaziladigan aniq summa
                    </p>
                    <p className="text-[22px] font-bold text-[#191B24] font-mono tabular-nums mt-0.5">
                      {formatMoneyUz(activePayment.payment.unique_amount)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(String(activePayment.payment.unique_amount), 'Summa')
                    }
                    className="h-9 px-3 rounded-[12px] bg-white/90 border border-white text-[#191B24] text-[12px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Nusxa</span>
                  </button>
                </div>

                <div className="liquid-glass-card rounded-[20px] p-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[12px] text-[#424656]">Karta raqami</p>
                    <p className="font-mono text-[15px] font-bold text-[#191B24] tabular-nums mt-0.5 truncate">
                      {activePayment.card || 'Admin kartasi sozlanmagan'}
                    </p>
                    {activePayment.cardHolder && (
                      <p className="text-[12px] font-medium text-[#424656] mt-0.5 truncate">
                        {activePayment.cardHolder}
                      </p>
                    )}
                  </div>
                  {activePayment.card && (
                    <button
                      type="button"
                      onClick={() => handleCopy(activePayment.card.replace(/\s+/g, ''), 'Karta')}
                      className="h-9 px-3 rounded-[12px] bg-white/90 border border-white text-[#191B24] text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Nusxa</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[13px] px-1">
                  <span className="text-[#424656]">Ariza amal qilish vaqti</span>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      remainingSec < 120 ? 'text-[#BA1A1A]' : 'text-[#191B24]'
                    }`}
                  >
                    {remainingSec > 0 ? `${minutes}:${seconds}` : 'Muddati tugadi'}
                  </span>
                </div>

                <p className="text-[13px] text-[#424656] leading-relaxed">
                  {activePayment.instructions}
                </p>

                <input
                  key="payment-receipt-input"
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
                    className={`w-full h-12 rounded-[14px] text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      receiptSent
                        ? 'bg-[#D1FAE5] text-[#065F46] border border-[#059669]/25'
                        : 'bg-[#0050CB] hover:bg-[#0066FF] text-white'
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
                        <span>Chek yuborildi (tekshirilmoqda)</span>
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
                      className="h-11 rounded-[14px] bg-white/80 border border-white text-[#191B24] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                      <span>Tekshirish</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openTelegramBotLink(masterBotUsername)}
                      className="h-11 rounded-[14px] bg-white/80 border border-white text-[#191B24] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5 text-[#0050CB]" />
                      <span>Botga yuborish</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleCancelPayment}
                    className="w-full h-10 rounded-[12px] text-[#424656] hover:text-[#BA1A1A] text-[13px] font-medium transition-colors"
                  >
                    {cancelling ? 'Bekor qilinmoqda...' : 'Arizani bekor qilish'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
