import { Bot, Phone, Star } from 'lucide-react';
import type { PaymentItem, UserProfile } from '../types';
import { formatDateUz, formatMoneyUz } from '../lib/api';

interface ProfileScreenProps {
  user: UserProfile;
  payments: PaymentItem[];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function ProfileScreen({ user, payments }: ProfileScreenProps) {
  const planName =
    user.effective_plan === 'business'
      ? 'Biznes'
      : user.effective_plan === 'pro'
      ? 'Pro'
      : 'Free';

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
          <Bot className="w-5 h-5" strokeWidth={2.2} />
        </div>
        <h1 className="text-[20px] font-bold tracking-tight text-[#0F172A]">
          Profil
        </h1>
      </header>

      {/* User Card */}
      <article className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-full bg-[#2563EB] text-white flex items-center justify-center text-[18px] font-bold shrink-0">
            {getInitials(user.full_name)}
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[16px] font-semibold text-[#0F172A] truncate">
                {user.full_name}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FACC15] text-[#0F172A] text-[11px] font-bold shrink-0">
                <Star className="w-3 h-3 fill-current" />
                {planName}
              </span>
            </div>
            <span className="font-mono text-[13px] text-[#64748B] tabular-nums">
              ID: {user.tg_user_id}
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-[#E2E8F0] flex flex-col gap-2 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#64748B] inline-flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              Telefon
            </span>
            <span className="font-mono font-medium text-[#0F172A] tabular-nums">
              {user.phone || "Tasdiqlanmagan"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#64748B]">Amal qilish muddati</span>
            <span className="font-semibold text-[#0F172A] tabular-nums">
              {user.plan_expires_at ? formatDateUz(user.plan_expires_at) : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#64748B]">Ulangan botlar</span>
            <span className="font-semibold text-[#0F172A] tabular-nums">
              {user.bots_count} / {user.limits.max_bots}
            </span>
          </div>
        </div>
      </article>

      {/* Payment History */}
      <section className="flex flex-col gap-3" aria-label="To'lovlar tarixi">
        <h2 className="text-[16px] font-semibold text-[#0F172A]">
          To&apos;lovlar tarixi
        </h2>

        {payments.length === 0 ? (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-6 text-center text-[13px] text-[#64748B]">
            Hozircha to&apos;lovlar tarixi bo&apos;sh.
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {payments.map((payment) => {
              const title =
                payment.plan === 'business' ? 'Biznes tarifi' : 'Pro tarifi';
              const cycle = payment.billing_cycle === 'yearly' ? 'Yillik' : 'Oylik';

              let statusClass = 'bg-[#FACC15] text-[#0F172A]';
              let statusText = 'Kutilmoqda';
              if (payment.status === 'paid') {
                statusClass = 'bg-[#DCFCE7] text-[#15803D]';
                statusText = 'Tasdiqlangan';
              } else if (payment.status === 'rejected') {
                statusClass = 'bg-[#FEE2E2] text-[#B91C1C]';
                statusText = 'Rad etilgan';
              } else if (payment.status === 'expired') {
                statusClass = 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]';
                statusText = 'Muddati tugagan';
              }

              return (
                <div
                  key={payment.id}
                  className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-[#0F172A]">
                      {title} • {cycle}
                    </p>
                    <p className="text-[13px] text-[#64748B] tabular-nums mt-0.5">
                      {formatDateUz(payment.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[14px] font-semibold text-[#0F172A] tabular-nums">
                      {formatMoneyUz(payment.unique_amount)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusClass}`}
                    >
                      {statusText}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
