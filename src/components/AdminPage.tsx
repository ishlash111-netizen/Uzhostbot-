import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bot,
  Check,
  FileCode2,
  Loader2,
  Lock,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminDashboardData, PlanId } from '../types';
import { api, ApiError, formatDateUz, formatFileSize, formatMoneyUz } from '../lib/api';

interface AdminPageProps {
  onBackHome: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

type AdminTab = 'payments' | 'requests' | 'users' | 'bots';

export function AdminPage({ onBackHome, onToast }: AdminPageProps) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [deniedMessage, setDeniedMessage] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('payments');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setDeniedMessage(null);
    try {
      const res = await api.getAdminData();
      setData(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setDeniedMessage(err.message);
      } else {
        setDeniedMessage("Bu bo'lim faqat platforma administratori uchun yopiq.");
      }
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (
    key: string,
    payload: Parameters<typeof api.adminAction>[0],
    successText: string
  ) => {
    setBusyId(key);
    try {
      await api.adminAction(payload);
      onToast('success', successText);
      await load();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Amal bajarilmadi.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-white flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (deniedMessage || !data) {
    return (
      <div className="min-h-screen w-full bg-white flex items-center justify-center px-5">
        <div className="w-full max-w-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-6 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[20px] font-bold text-[#0F172A]">Ruxsat yo&apos;q</h1>
            <p className="text-[14px] text-[#64748B] leading-relaxed">
              {deniedMessage || "Bu sahifa faqat platforma administratori (ADMIN_TG_ID) uchun ochiladi."}
            </p>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full h-11 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Bosh sahifaga qaytish</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-white">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Orqaga"
              className="w-10 h-10 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F172A]"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-[20px] font-bold text-[#0F172A]">Admin panel</h1>
              <p className="text-[12px] text-[#64748B]">BotHost Uz boshqaruvi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            className="h-9 px-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9]"
          >
            Yangilash
          </button>
        </header>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4">
            <p className="text-[12px] text-[#64748B]">Foydalanuvchilar</p>
            <p className="text-[22px] font-bold text-[#0F172A] tabular-nums mt-1">
              {data.stats.users_count}
            </p>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4">
            <p className="text-[12px] text-[#64748B]">Faol / Jami botlar</p>
            <p className="text-[22px] font-bold text-[#0F172A] tabular-nums mt-1">
              {data.stats.active_bots_count} / {data.stats.bots_count}
            </p>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4">
            <p className="text-[12px] text-[#64748B]">Kutilayotgan to&apos;lovlar</p>
            <p className="text-[22px] font-bold text-[#0F172A] tabular-nums mt-1">
              {data.stats.pending_payments_count}
            </p>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4">
            <p className="text-[12px] text-[#64748B]">Jami tushum</p>
            <p className="text-[18px] font-bold text-[#0F172A] tabular-nums mt-1">
              {formatMoneyUz(data.stats.revenue_total)}
            </p>
          </div>
        </section>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] overflow-x-auto">
          {(
            [
              { id: 'payments', label: `To'lovlar (${data.stats.pending_payments_count})` },
              { id: 'requests', label: `Fayllar (${data.stats.new_requests_count})` },
              { id: 'users', label: `Foydalanuvchilar (${data.stats.users_count})` },
              { id: 'bots', label: `Botlar (${data.stats.bots_count})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-9 px-3.5 rounded-xl text-[13px] font-semibold whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-white text-[#2563EB] border border-[#E2E8F0] shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Payments */}
        {tab === 'payments' && (
          <div className="flex flex-col gap-3">
            {data.payments.length === 0 ? (
              <p className="text-[14px] text-[#64748B] text-center py-10">
                To&apos;lovlar yo&apos;q.
              </p>
            ) : (
              data.payments.map((p) => (
                <div
                  key={p.id}
                  className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[15px] font-semibold text-[#0F172A]">
                        {p.owners?.full_name || `ID: ${p.owner_tg_id}`}
                      </span>
                      <span className="font-mono text-[12px] text-[#64748B]">
                        {p.owners?.phone || "tel yo'q"}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#64748B] tabular-nums mt-0.5">
                      {p.plan.toUpperCase()} • {p.duration_days} kun •{' '}
                      <strong className="text-[#0F172A]">
                        {formatMoneyUz(p.unique_amount)}
                      </strong>{' '}
                      • {formatDateUz(p.created_at)}
                    </p>
                  </div>

                  {p.status === 'pending' ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() =>
                          runAction(
                            p.id,
                            { action: 'approve_payment', payment_id: p.id },
                            "To'lov tasdiqlandi."
                          )
                        }
                        className="h-9 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-4 h-4" />
                        <span>Tasdiqlash</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() =>
                          runAction(
                            p.id,
                            { action: 'reject_payment', payment_id: p.id },
                            "To'lov rad etildi."
                          )
                        }
                        className="h-9 px-3 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-[13px] font-semibold inline-flex items-center gap-1"
                      >
                        <X className="w-4 h-4" />
                        <span>Rad</span>
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`px-2.5 py-1 rounded-full text-[12px] font-semibold self-start sm:self-center ${
                        p.status === 'paid'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B]'
                      }`}
                    >
                      {p.status === 'paid'
                        ? 'Tasdiqlangan'
                        : p.status === 'rejected'
                        ? 'Rad etilgan'
                        : 'Muddati tugagan'}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* File Requests */}
        {tab === 'requests' && (
          <div className="flex flex-col gap-3">
            {data.requests.length === 0 ? (
              <p className="text-[14px] text-[#64748B] text-center py-10">
                Fayl arizalari yo&apos;q.
              </p>
            ) : (
              data.requests.map((r) => (
                <div
                  key={r.id}
                  className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <FileCode2 className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="font-mono text-[14px] font-semibold text-[#0F172A] break-all">
                          {r.file_name}
                        </p>
                        <p className="text-[12px] text-[#64748B] tabular-nums">
                          {r.owners?.full_name || r.owner_tg_id} •{' '}
                          {r.owners?.phone || "tel yo'q"} • {formatFileSize(r.file_size)}
                        </p>
                      </div>
                    </div>
                    <select
                      value={r.status || 'new'}
                      disabled={busyId === r.id}
                      onChange={(e) =>
                        runAction(
                          r.id,
                          {
                            action: 'update_request_status',
                            request_id: r.id,
                            status: e.target.value as 'new' | 'reviewed' | 'done',
                          },
                          'Ariza holati yangilandi.'
                        )
                      }
                      className="h-9 px-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[12px] font-semibold text-[#0F172A]"
                    >
                      <option value="new">Yangi</option>
                      <option value="reviewed">Ko&apos;rilmoqda</option>
                      <option value="done">Tayyor</option>
                    </select>
                  </div>
                  {r.note && (
                    <p className="text-[13px] text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
                      {r.note}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Users */}
        {tab === 'users' && (
          <div className="flex flex-col gap-3">
            {data.users.map((u) => (
              <div
                key={u.tg_user_id}
                className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[15px] font-semibold text-[#0F172A]">
                      {u.full_name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#FACC15] text-[#0F172A] text-[11px] font-bold uppercase">
                      {u.plan}
                    </span>
                    {u.is_banned && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#B91C1C] text-[11px] font-semibold">
                        Bloklangan
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[12px] text-[#64748B] tabular-nums mt-0.5">
                    ID: {u.tg_user_id} • {u.phone || "tel yo'q"} • Tugash:{' '}
                    {formatDateUz(u.plan_expires_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={busyId === `pro-${u.tg_user_id}`}
                    onClick={() =>
                      runAction(
                        `pro-${u.tg_user_id}`,
                        {
                          action: 'grant_plan',
                          tg_user_id: u.tg_user_id,
                          plan: 'pro' as PlanId,
                          days: 30,
                        },
                        'Pro 30 kun berildi.'
                      )
                    }
                    className="h-9 px-3 rounded-xl bg-[#EEF0FF] text-[#2563EB] text-[12px] font-semibold"
                  >
                    +30 kun Pro
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `ban-${u.tg_user_id}`}
                    onClick={() =>
                      runAction(
                        `ban-${u.tg_user_id}`,
                        {
                          action: 'toggle_ban',
                          tg_user_id: u.tg_user_id,
                          is_banned: !u.is_banned,
                        },
                        u.is_banned ? 'Blokdan chiqarildi.' : 'Foydalanuvchi bloklandi.'
                      )
                    }
                    className="h-9 px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-[12px] font-semibold inline-flex items-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>{u.is_banned ? 'Ochish' : 'Bloklash'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bots */}
        {tab === 'bots' && (
          <div className="flex flex-col gap-3">
            {data.bots.length === 0 ? (
              <p className="text-[14px] text-[#64748B] text-center py-10">
                Ulangan botlar yo&apos;q.
              </p>
            ) : (
              data.bots.map((b) => (
                <div
                  key={b.id}
                  className="bg-white border border-[#E2E8F0] rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Bot className="w-5 h-5 text-[#2563EB] shrink-0" />
                    <div className="min-w-0">
                      <p className="font-mono text-[14px] font-semibold text-[#0F172A] truncate">
                        @{b.bot_username}
                      </p>
                      <p className="text-[12px] text-[#64748B]">
                        Egasi: {b.owners?.full_name || b.owner_tg_id} •{' '}
                        {b.is_active ? 'Faol' : "To'xtatilgan"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    aria-label="Botni o'chirish"
                    onClick={() =>
                      runAction(
                        b.id,
                        { action: 'delete_bot', bot_id: b.id },
                        `@${b.bot_username} o'chirildi.`
                      )
                    }
                    className="h-9 px-3 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-[12px] font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>O&apos;chirish</span>
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
