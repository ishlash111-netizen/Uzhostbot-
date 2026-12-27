import { useState } from 'react';
import { Bell, Shield, CheckCircle2, AlertTriangle, Clock, X } from 'lucide-react';
import type { BotRequestItem, PaymentItem, UserProfile } from '../types';
import { formatMoneyUz } from '../lib/api';
import { hapticLight } from '../lib/telegram';
import { BrandLogo } from './BrandLogo';

interface AppHeaderProps {
  user: UserProfile;
  payments: PaymentItem[];
  botRequests: BotRequestItem[];
  onLogoClick: () => void;
  onOpenAdmin: () => void;
  onOpenPlans: () => void;
}

export function AppHeader({
  user,
  payments,
  botRequests,
  onLogoClick,
  onOpenAdmin,
  onOpenPlans,
}: AppHeaderProps) {
  const [open, setOpen] = useState(false);

  const pendingPayments = payments.filter((p) => p.status === 'pending');
  const activeRequests = botRequests.filter((r) => r.status !== 'done');
  const hasAlerts =
    user.is_expired ||
    user.days_left <= 3 ||
    pendingPayments.length > 0 ||
    activeRequests.length > 0 ||
    user.is_admin;

  return (
    <>
      <header className="relative z-20 w-full max-w-md mx-auto px-5 pt-4 pb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            hapticLight();
            onLogoClick();
          }}
          className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0050CB] rounded-xl"
        >
          <BrandLogo className="w-10 h-10" />
          <span className="font-headline text-[19px] font-bold tracking-tight text-[#191B24]">
            UzHosting
          </span>
        </button>

        <div className="relative flex items-center gap-2">
          {user.is_admin && (
            <button
              type="button"
              aria-label="Admin panel"
              onClick={() => {
                hapticLight();
                onOpenAdmin();
              }}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#0050CB]/10 backdrop-blur-xl border border-[#0050CB]/25 text-[#0050CB] hover:bg-[#0050CB] hover:text-white transition-colors"
            >
              <Shield className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </button>
          )}
          <button
            type="button"
            aria-label="Bildirishnomalar"
            onClick={() => {
              hapticLight();
              setOpen(true);
            }}
            className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/80 backdrop-blur-xl border border-white/90 text-[#191B24] shadow-[0_6px_18px_-6px_rgba(0,80,203,0.16)] hover:bg-white transition-colors"
          >
            <Bell className="w-[19px] h-[19px]" strokeWidth={2} />
            {hasAlerts && (
              <span
                role="status"
                aria-label="Yangi xabar"
                className="absolute top-2 right-2.5 inline-block w-2 h-2 rounded-full bg-[#F59E0B] ring-2 ring-white"
              />
            )}
          </button>
        </div>
      </header>

      {open && (
        <div
          className="fixed inset-0 z-[75] bg-[#191B24]/35 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md liquid-glass-card rounded-3xl p-5 flex flex-col gap-3 max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-[#191B24]">
                Bildirishnomalar
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={() => setOpen(false)}
                className="w-9 h-9 rounded-full bg-white/80 border border-white flex items-center justify-center text-[#424656]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {user.is_admin && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenAdmin();
                }}
                className="w-full p-3.5 rounded-2xl bg-[#0050CB] text-white flex items-center gap-3 text-left shadow-sm"
              >
                <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">Admin panel ochiq</p>
                  <p className="text-[12px] text-white/80">
                    To&apos;lovlar, botlar va foydalanuvchilarni boshqarish
                  </p>
                </div>
              </button>
            )}

            {user.is_expired ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenPlans();
                }}
                className="w-full p-3.5 rounded-2xl bg-[#FEF3C7]/90 border border-[#F59E0B]/40 flex items-start gap-3 text-left"
              >
                <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[14px] font-semibold text-[#78350F]">
                    Obuna muddati tugagan
                  </p>
                  <p className="text-[12px] text-[#78350F]/80 mt-0.5">
                    Botlaringiz ishlashi uchun Pro yoki Business tarifini faollashtiring.
                  </p>
                </div>
              </button>
            ) : (
              <div className="p-3.5 rounded-2xl bg-[#D1FAE5]/80 border border-[#059669]/20 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[14px] font-semibold text-[#065F46]">
                    Serverlar barqaror • 99.98%
                  </p>
                  <p className="text-[12px] text-[#065F46]/80 mt-0.5 tabular-nums">
                    Tarifingiz faol: {user.days_left} kun qoldi
                  </p>
                </div>
              </div>
            )}

            {pendingPayments.map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-2xl bg-white/80 border border-[#C2C6D8]/50 flex items-start gap-3"
              >
                <Clock className="w-5 h-5 text-[#0050CB] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[14px] font-semibold text-[#191B24]">
                    Kutilayotgan to&apos;lov ({p.plan.toUpperCase()})
                  </p>
                  <p className="text-[12px] text-[#424656] font-mono tabular-nums mt-0.5">
                    {formatMoneyUz(p.unique_amount)} • Tekshirilmoqda
                  </p>
                </div>
              </div>
            ))}

            {activeRequests.map((r) => (
              <div
                key={r.id}
                className="p-3.5 rounded-2xl bg-white/80 border border-[#C2C6D8]/50 flex items-start gap-3"
              >
                <Clock className="w-5 h-5 text-[#006591] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#191B24] truncate">
                    {r.file_name}
                  </p>
                  <p className="text-[12px] text-[#424656] mt-0.5">
                    Holat: {r.status === 'reviewed' ? "Ko'rib chiqilmoqda" : 'Yangi ariza'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
