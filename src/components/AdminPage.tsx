import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bot,
  Check,
  CreditCard,
  FileCode2,
  Film,
  Gift,
  Image as ImageIcon,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Paperclip,
  Pause,
  Play,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  Shield,
  Trash2,
  UserMinus,
  X,
} from 'lucide-react';
import type { AdminDashboardData, AdminUserItem, PlanId } from '../types';
import { api, ApiError, formatDateUz, formatFileSize, formatMoneyUz } from '../lib/api';
import { AmbientGlassBackground } from './BrandLogo';

interface AdminPageProps {
  onBackHome: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

type AdminTab = 'payments' | 'requests' | 'users' | 'bots' | 'broadcast' | 'settings';

export function AdminPage({ onBackHome, onToast }: AdminPageProps) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [deniedMessage, setDeniedMessage] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('payments');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters & Search
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'paid' | 'rejected'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [botSearch, setBotSearch] = useState('');

  // Modals
  const [dmTarget, setDmTarget] = useState<{ tg_user_id: number; name: string } | null>(null);
  const [dmText, setDmText] = useState('');
  const [grantTarget, setGrantTarget] = useState<AdminUserItem | null>(null);
  const [grantPlan, setGrantPlan] = useState<PlanId>('pro');
  const [grantDays, setGrantDays] = useState<number>(30);
  const [revokeTarget, setRevokeTarget] = useState<AdminUserItem | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Global broadcast
  const [broadcastTarget, setBroadcastTarget] = useState<'all' | 'registered' | 'paid' | 'free'>('all');
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastFile, setBroadcastFile] = useState<File | null>(null);
  const [broadcastPreviewUrl, setBroadcastPreviewUrl] = useState<string | null>(null);
  const broadcastFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (broadcastPreviewUrl) {
        URL.revokeObjectURL(broadcastPreviewUrl);
      }
    };
  }, [broadcastPreviewUrl]);

  const clearBroadcastFile = () => {
    if (broadcastPreviewUrl) {
      URL.revokeObjectURL(broadcastPreviewUrl);
    }
    setBroadcastPreviewUrl(null);
    setBroadcastFile(null);
    if (broadcastFileInputRef.current) {
      broadcastFileInputRef.current.value = '';
    }
  };

  const handleBroadcastFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const maxBytes = 4.4 * 1024 * 1024;
    if (file.size > maxBytes) {
      onToast('error', "Fayl hajmi 4.4 MB dan oshmasligi kerak.");
      e.target.value = '';
      return;
    }
    if (broadcastPreviewUrl) {
      URL.revokeObjectURL(broadcastPreviewUrl);
    }
    setBroadcastFile(file);
    if (file.type.startsWith('image/')) {
      setBroadcastPreviewUrl(URL.createObjectURL(file));
    } else {
      setBroadcastPreviewUrl(null);
    }
  };

  // Platform settings (card & plan prices)
  const [cardInput, setCardInput] = useState('');
  const [cardHolderInput, setCardHolderInput] = useState('');
  const [proMonthlyInput, setProMonthlyInput] = useState('20000');
  const [proYearlyInput, setProYearlyInput] = useState('199000');
  const [bizMonthlyInput, setBizMonthlyInput] = useState('59000');
  const [bizYearlyInput, setBizYearlyInput] = useState('590000');

  const load = useCallback(async () => {
    setLoading(true);
    setDeniedMessage(null);
    try {
      const res = await api.getAdminData();
      setData(res);
      if (res.settings) {
        setCardInput(res.settings.payment_card || '');
        setCardHolderInput(res.settings.card_holder || '');
        setProMonthlyInput(String(res.settings.pro_monthly_price ?? 20000));
        setProYearlyInput(String(res.settings.pro_yearly_price ?? 199000));
        setBizMonthlyInput(String(res.settings.business_monthly_price ?? 59000));
        setBizYearlyInput(String(res.settings.business_yearly_price ?? 590000));
      }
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
      const res = await api.adminAction(payload);
      onToast('success', successText);
      await load();
      return res;
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Amal bajarilmadi.');
      return null;
    } finally {
      setBusyId(null);
    }
  };

  const filteredPayments = useMemo(() => {
    if (!data) return [];
    if (paymentFilter === 'all') return data.payments;
    return data.payments.filter((p) => p.status === paymentFilter);
  }, [data, paymentFilter]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) ||
        String(u.tg_user_id).includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q)
    );
  }, [data, userSearch]);

  const filteredBots = useMemo(() => {
    if (!data) return [];
    const q = botSearch.trim().toLowerCase();
    if (!q) return data.bots;
    return data.bots.filter(
      (b) =>
        b.bot_username.toLowerCase().includes(q) ||
        (b.owners?.full_name || '').toLowerCase().includes(q) ||
        String(b.owner_tg_id).includes(q)
    );
  }, [data, botSearch]);

  if (loading) {
    return (
      <div className="min-h-screen w-full relative overflow-hidden bg-[#F4F8FF] flex items-center justify-center">
        <AmbientGlassBackground />
        <Loader2 className="relative z-10 w-8 h-8 animate-spin text-[#0050CB]" />
      </div>
    );
  }

  if (deniedMessage || !data) {
    return (
      <div className="min-h-screen w-full relative overflow-hidden bg-[#F4F8FF] flex items-center justify-center px-5">
        <AmbientGlassBackground />
        <div className="relative z-10 w-full max-w-sm liquid-glass-card rounded-[24px] p-6 flex flex-col items-center text-center gap-4">
          <div className="w-12 h-12 rounded-[14px] bg-[#FFDAD6] text-[#BA1A1A] flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-[20px] font-bold text-[#191B24]">Ruxsat yo&apos;q</h1>
            <p className="text-[14px] text-[#424656] leading-relaxed">
              {deniedMessage || 'Bu sahifa faqat platforma administratorlari uchun ochiladi.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onBackHome}
            className="w-full h-11 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Bosh sahifaga qaytish</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full relative overflow-x-hidden bg-[#F4F8FF]">
      <AmbientGlassBackground />
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-12 flex flex-col gap-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Orqaga"
              className="w-10 h-10 rounded-full liquid-glass-soft flex items-center justify-center text-[#191B24]"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[#0050CB]" />
                <h1 className="font-headline text-[20px] font-bold text-[#191B24]">Admin panel</h1>
              </div>
              <p className="text-[12px] text-[#424656]">UzHosting to&apos;liq boshqaruvi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            className="h-9 px-3.5 rounded-full liquid-glass-soft text-[13px] font-semibold text-[#191B24] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Yangilash</span>
          </button>
        </header>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="liquid-glass-card rounded-[20px] p-4">
            <p className="text-[12px] text-[#424656]">Foydalanuvchilar</p>
            <p className="font-mono text-[22px] font-bold text-[#191B24] tabular-nums mt-1">
              {data.stats.users_count}
            </p>
          </div>
          <div className="liquid-glass-card rounded-[20px] p-4">
            <p className="text-[12px] text-[#424656]">Faol / Jami botlar</p>
            <p className="font-mono text-[22px] font-bold text-[#191B24] tabular-nums mt-1">
              {data.stats.active_bots_count} / {data.stats.bots_count}
            </p>
          </div>
          <div className="liquid-glass-card rounded-[20px] p-4">
            <p className="text-[12px] text-[#424656]">Kutilayotgan to&apos;lovlar</p>
            <p className="font-mono text-[22px] font-bold text-[#0050CB] tabular-nums mt-1">
              {data.stats.pending_payments_count}
            </p>
          </div>
          <div className="liquid-glass-card rounded-[20px] p-4">
            <p className="text-[12px] text-[#424656]">Jami tushum</p>
            <p className="font-mono text-[18px] font-bold text-[#191B24] tabular-nums mt-1">
              {formatMoneyUz(data.stats.revenue_total)}
            </p>
          </div>
        </section>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-full bg-white/75 backdrop-blur-xl border border-white overflow-x-auto shadow-[0_8px_24px_-10px_rgba(0,80,203,0.1)]">
          {(
            [
              { id: 'payments', label: `To'lovlar (${data.stats.pending_payments_count})` },
              { id: 'requests', label: `Fayllar (${data.stats.new_requests_count})` },
              { id: 'users', label: `Foydalanuvchilar (${data.stats.users_count})` },
              { id: 'bots', label: `Botlar (${data.stats.bots_count})` },
              { id: 'broadcast', label: 'Xabar berish' },
              { id: 'settings', label: 'Sozlamalar' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-9 px-3.5 rounded-full text-[13px] font-semibold whitespace-nowrap transition-all ${
                tab === item.id
                  ? 'bg-[#0050CB] text-white liquid-glass-active-pill'
                  : 'text-[#424656] hover:text-[#191B24]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Payments */}
        {tab === 'payments' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Barchasi' },
                  { id: 'pending', label: 'Kutilmoqda' },
                  { id: 'paid', label: 'Tasdiqlangan' },
                  { id: 'rejected', label: 'Rad etilgan' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setPaymentFilter(f.id)}
                  className={`h-8 px-3 rounded-full text-[12px] font-semibold whitespace-nowrap border ${
                    paymentFilter === f.id
                      ? 'bg-[#0050CB] text-white border-[#0050CB]'
                      : 'bg-white text-[#64748B] border-[#E2E8F0]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredPayments.length === 0 ? (
              <p className="text-[14px] text-[#64748B] text-center py-10">
                To&apos;lovlar yo&apos;q.
              </p>
            ) : (
              filteredPayments.map((p) => (
                <div
                  key={p.id}
                  className="liquid-glass-card rounded-[20px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {p.receipt_file_id && (
                      <button
                        type="button"
                        disabled={busyId === `rcpt-${p.id}`}
                        onClick={() =>
                          runAction(
                            `rcpt-${p.id}`,
                            { action: 'send_receipt_to_admin', payment_id: p.id },
                            'Chek botingizga yuborildi.'
                          )
                        }
                        className="h-9 px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-[12px] font-semibold inline-flex items-center gap-1"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-[#0050CB]" />
                        <span>Chek</span>
                      </button>
                    )}

                    {p.status === 'pending' ? (
                      <>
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
                          className="h-9 px-3 rounded-xl bg-[#0050CB] hover:bg-[#0066FF] text-white text-[13px] font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-4 h-4" />
                          <span>Tasdiqlash</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => {
                            setRejectTargetId(p.id);
                            setRejectReason('');
                          }}
                          className="h-9 px-3 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-[13px] font-semibold inline-flex items-center gap-1"
                        >
                          <X className="w-4 h-4" />
                          <span>Rad</span>
                        </button>
                      </>
                    ) : (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[12px] font-semibold ${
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
                  className="liquid-glass-card rounded-[20px] p-4 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <FileCode2 className="w-5 h-5 text-[#0050CB] shrink-0 mt-0.5" />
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
                    <div className="flex items-center gap-2 shrink-0">
                      {r.owner_tg_id && (
                        <button
                          type="button"
                          onClick={() => {
                            setDmTarget({
                              tg_user_id: Number(r.owner_tg_id),
                              name: r.owners?.full_name || String(r.owner_tg_id),
                            });
                            setDmText('');
                          }}
                          className="h-9 px-2.5 rounded-xl bg-[#EEF0FF] text-[#0050CB] text-[12px] font-semibold inline-flex items-center gap-1"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Xabar</span>
                        </button>
                      )}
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
                              notify_user: true,
                            },
                            'Ariza holati yangilandi va foydalanuvchiga xabar berildi.'
                          )
                        }
                        className="h-9 px-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[12px] font-semibold text-[#0F172A]"
                      >
                        <option value="new">Yangi</option>
                        <option value="reviewed">Ko&apos;rilmoqda</option>
                        <option value="done">Tayyor</option>
                      </select>
                    </div>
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
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Ism, username, telefon yoki TG ID bo'yicha qidirish..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
              />
            </div>

            {filteredUsers.map((u) => (
              <div
                key={u.tg_user_id}
                className="liquid-glass-card rounded-[20px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                    onClick={() => {
                      setGrantTarget(u);
                      setGrantPlan('pro');
                      setGrantDays(30);
                    }}
                    className="h-9 px-3 rounded-xl bg-[#EEF0FF] text-[#0050CB] text-[12px] font-semibold inline-flex items-center gap-1 mac-press"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    <span>Tarif berish</span>
                  </button>
                  {(u.plan !== 'free' || Boolean(u.plan_expires_at)) && (
                    <button
                      type="button"
                      onClick={() => setRevokeTarget(u)}
                      className="h-9 px-3 rounded-xl bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-[12px] font-semibold inline-flex items-center gap-1 mac-press"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      <span>Obunani olib tashlash</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDmTarget({ tg_user_id: u.tg_user_id, name: u.full_name });
                      setDmText('');
                    }}
                    className="h-9 px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-[12px] font-semibold inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[#0050CB]" />
                    <span>Xabar</span>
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
                    className={`h-9 px-3 rounded-xl border text-[12px] font-semibold inline-flex items-center gap-1 ${
                      u.is_banned
                        ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#15803D]'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#B91C1C]'
                    }`}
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={botSearch}
                  onChange={(e) => setBotSearch(e.target.value)}
                  placeholder="Bot username yoki egasi bo'yicha qidirish..."
                  className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === 'stop-all'}
                  onClick={() =>
                    runAction(
                      'stop-all',
                      { action: 'stop_all_bots' },
                      "Barcha faol botlar vaqtincha to'xtatildi."
                    )
                  }
                  className="h-10 px-3 rounded-xl bg-[#FEFCE8] border border-[#FACC15] text-[#854D0E] text-[12px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Hammasini to&apos;xtatish</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === 'start-all'}
                  onClick={() =>
                    runAction(
                      'start-all',
                      { action: 'start_all_bots' },
                      'Barcha botlar qayta faollashtirildi.'
                    )
                  }
                  className="h-10 px-3 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] text-[#15803D] text-[12px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Hammasini yoqish</span>
                </button>
              </div>
            </div>

            {filteredBots.length === 0 ? (
              <p className="text-[14px] text-[#64748B] text-center py-10">
                Ulangan botlar yo&apos;q.
              </p>
            ) : (
              filteredBots.map((b) => (
                <div
                  key={b.id}
                  className="liquid-glass-card rounded-[20px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Bot className="w-5 h-5 text-[#0050CB] shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-mono text-[14px] font-semibold text-[#0F172A] truncate">
                          @{b.bot_username}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            b.is_active
                              ? 'bg-[#DCFCE7] text-[#15803D]'
                              : 'bg-[#F1F5F9] text-[#64748B]'
                          }`}
                        >
                          {b.is_active ? 'Faol' : "To'xtatilgan"}
                        </span>
                      </div>
                      <p className="text-[12px] text-[#64748B]">
                        Egasi: {b.owners?.full_name || b.owner_tg_id} • ID: {b.owner_tg_id}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === `tog-${b.id}`}
                      onClick={() =>
                        runAction(
                          `tog-${b.id}`,
                          { action: 'toggle_bot', bot_id: b.id, is_active: !b.is_active },
                          b.is_active ? `@${b.bot_username} to'xtatildi.` : `@${b.bot_username} yoqildi.`
                        )
                      }
                      className={`h-9 px-3 rounded-xl border text-[12px] font-semibold inline-flex items-center gap-1 ${
                        b.is_active
                          ? 'bg-[#FEFCE8] border-[#FACC15] text-[#854D0E]'
                          : 'bg-[#DCFCE7] border-[#86EFAC] text-[#15803D]'
                      }`}
                    >
                      {b.is_active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{b.is_active ? "To'xtatish" : 'Yoqish'}</span>
                    </button>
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
                      className="h-9 px-3 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-[12px] font-semibold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>O&apos;chirish</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Global Broadcast */}
        {tab === 'broadcast' && (
          <div className="liquid-glass-card rounded-[20px] p-5 flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#0050CB] flex items-center justify-center">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[16px] font-bold text-[#0F172A]">
                  Umumiy xabar yuborish
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  Platforma foydalanuvchilariga asosiy bot orqali xabar jo&apos;natish
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-semibold text-[#0F172A]">
                Qabul qiluvchilar
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'all', label: 'Barchaga' },
                    { id: 'registered', label: "Ro'yxatdan o'tganlar" },
                    { id: 'paid', label: 'Pro / Biznes' },
                    { id: 'free', label: 'Free tarif' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBroadcastTarget(t.id)}
                    className={`h-9 px-3 rounded-xl text-[12px] font-semibold border transition-colors ${
                      broadcastTarget === t.id
                        ? 'bg-[#0050CB] text-white border-[#0050CB]'
                        : 'bg-[#F8FAFC] text-[#0F172A] border-[#E2E8F0]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-semibold text-[#0F172A]">
                Media yoki fayl biriktirish (ixtiyoriy)
              </label>
              <input
                key="broadcast-media-input"
                ref={broadcastFileInputRef}
                type="file"
                onChange={handleBroadcastFileChange}
                className="hidden"
              />
              {broadcastFile ? (
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {broadcastPreviewUrl ? (
                      <img
                        src={broadcastPreviewUrl}
                        alt="Yuklangan rasm"
                        className="w-12 h-12 rounded-lg object-cover border border-[#E2E8F0] shrink-0"
                      />
                    ) : broadcastFile.type.startsWith('video/') ? (
                      <div className="w-11 h-11 rounded-lg bg-[#EEF0FF] text-[#0050CB] flex items-center justify-center shrink-0">
                        <Film className="w-5 h-5" />
                      </div>
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-[#EEF0FF] text-[#0050CB] flex items-center justify-center shrink-0">
                        <Paperclip className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                        {broadcastFile.name}
                      </p>
                      <p className="text-[11px] text-[#64748B] tabular-nums">
                        {formatFileSize(broadcastFile.size)}
                        {broadcastFile.type === 'image/gif' || broadcastFile.name.toLowerCase().endsWith('.gif')
                          ? ' • GIF'
                          : broadcastFile.type.startsWith('image/')
                          ? ' • Rasm'
                          : broadcastFile.type.startsWith('video/')
                          ? ' • Video'
                          : ' • Fayl'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Faylni olib tashlash"
                    onClick={clearBroadcastFile}
                    className="w-8 h-8 rounded-full bg-white border border-[#E2E8F0] text-[#64748B] hover:text-[#DC2626] flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => broadcastFileInputRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-[#0050CB]/45 bg-[#F8FAFC] hover:bg-[#EEF4FF]/70 px-4 py-4 flex items-center justify-center gap-2 text-[13px] font-semibold text-[#0050CB] transition-colors mac-press"
                >
                  <Paperclip className="w-4 h-4" />
                  <span>Rasm, video, GIF yoki fayl tanlash (max 4.4 MB)</span>
                </button>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-semibold text-[#0F172A]">
                Xabar matni {broadcastFile ? '(izoh, ixtiyoriy)' : ''}
              </label>
              <textarea
                rows={5}
                maxLength={3500}
                value={broadcastText}
                onChange={(e) => setBroadcastText(e.target.value)}
                placeholder="Yangilik, aksiyalar yoki texnik xabar matnini yozing..."
                className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
              />
              <span className="text-[11px] text-[#64748B] text-right tabular-nums">
                {broadcastText.length} / 3500
              </span>
            </div>

            <button
              type="button"
              disabled={busyId === 'broadcast-all' || (!broadcastText.trim() && !broadcastFile)}
              onClick={async () => {
                setBusyId('broadcast-all');
                try {
                  const res = await api.adminBroadcast(
                    broadcastTarget,
                    broadcastText.trim(),
                    broadcastFile
                  );
                  onToast(
                    'success',
                    `Yuborildi: ${res.sent ?? 0} ta • Xato: ${res.failed ?? 0} ta`
                  );
                  setBroadcastText('');
                  clearBroadcastFile();
                } catch (err) {
                  onToast(
                    'error',
                    err instanceof ApiError ? err.message : 'Xabarnoma yuborilmadi.'
                  );
                } finally {
                  setBusyId(null);
                }
              }}
              className="w-full h-12 rounded-2xl bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 mac-press"
            >
              {busyId === 'broadcast-all' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>Barchaga yuborish</span>
            </button>
          </div>
        )}

        {/* Settings (Card & Plan Prices) */}
        {tab === 'settings' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const parseIntVal = (raw: string) => Math.round(Number(String(raw).replace(/\s+/g, '')));
              const proMonthly = parseIntVal(proMonthlyInput);
              const proYearly = parseIntVal(proYearlyInput);
              const bizMonthly = parseIntVal(bizMonthlyInput);
              const bizYearly = parseIntVal(bizYearlyInput);

              if (
                !Number.isFinite(proMonthly) ||
                !Number.isFinite(proYearly) ||
                !Number.isFinite(bizMonthly) ||
                !Number.isFinite(bizYearly)
              ) {
                onToast('error', "Narxlarni to'g'ri raqam bilan kiriting.");
                return;
              }

              await runAction(
                'save-settings',
                {
                  action: 'update_settings',
                  payment_card: cardInput.trim(),
                  card_holder: cardHolderInput.trim(),
                  pro_monthly_price: proMonthly,
                  pro_yearly_price: proYearly,
                  business_monthly_price: bizMonthly,
                  business_yearly_price: bizYearly,
                },
                "Karta va tarif narxlari saqlandi!"
              );
            }}
            className="flex flex-col gap-4"
          >
            {data.settings?.table_ready === false && (
              <div className="liquid-glass-card-warning rounded-[20px] p-4 flex flex-col gap-1.5">
                <p className="text-[13px] font-bold text-[#78350F]">
                  Diqqat: `app_settings` jadvali hali yaratilmagan
                </p>
                <p className="text-[12px] text-[#78350F]/90 leading-relaxed">
                  O&apos;zgarishlar saqlanishi uchun `schema.sql` faylidagi `app_settings` SQL kodini bir marta Supabase → SQL Editor da ishga tushiring.
                </p>
              </div>
            )}

            {/* Payment Card Section */}
            <div className="liquid-glass-card rounded-[20px] p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#0050CB] flex items-center justify-center">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-[16px] font-bold text-[#191B24]">
                    To&apos;lov kartasi
                  </h2>
                  <p className="text-[12px] text-[#424656]">
                    Tarif sotib olish oynasida ko&apos;rsatiladigan karta ma&apos;lumotlari
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-card-number" className="text-[13px] font-semibold text-[#191B24]">
                  Karta raqami
                </label>
                <input
                  id="admin-card-number"
                  type="text"
                  inputMode="numeric"
                  value={cardInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 20);
                    setCardInput(digits.replace(/(\d{4})(?=\d)/g, '$1 '));
                  }}
                  placeholder="8600 0000 0000 0000"
                  className="w-full h-11 px-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 font-mono text-[15px] font-semibold text-[#191B24] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-card-holder" className="text-[13px] font-semibold text-[#191B24]">
                  Karta egasi (ixtiyoriy)
                </label>
                <input
                  id="admin-card-holder"
                  type="text"
                  maxLength={80}
                  value={cardHolderInput}
                  onChange={(e) => setCardHolderInput(e.target.value)}
                  placeholder="Masalan: ALI VALIYEV"
                  className="w-full h-11 px-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 text-[14px] text-[#191B24] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                />
              </div>
            </div>

            {/* Pricing Section */}
            <div className="liquid-glass-card rounded-[20px] p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#0050CB] flex items-center justify-center">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-[16px] font-bold text-[#191B24]">
                    Tarif narxlari
                  </h2>
                  <p className="text-[12px] text-[#424656]">
                    O&apos;zgarishlar Mini App va yangi to&apos;lovlarga darhol qo&apos;llanadi
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="admin-pro-monthly" className="text-[13px] font-semibold text-[#191B24]">
                    Pro — Oylik (so&apos;m)
                  </label>
                  <input
                    id="admin-pro-monthly"
                    type="number"
                    min={1000}
                    max={100000000}
                    step={500}
                    value={proMonthlyInput}
                    onChange={(e) => setProMonthlyInput(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 font-mono text-[14px] font-semibold text-[#191B24] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                  />
                  <span className="text-[11px] text-[#424656] font-mono tabular-nums">
                    Ko&apos;rinishi: {formatMoneyUz(Number(proMonthlyInput) || 0)}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="admin-pro-yearly" className="text-[13px] font-semibold text-[#191B24]">
                    Pro — Yillik (so&apos;m)
                  </label>
                  <input
                    id="admin-pro-yearly"
                    type="number"
                    min={1000}
                    max={100000000}
                    step={1000}
                    value={proYearlyInput}
                    onChange={(e) => setProYearlyInput(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 font-mono text-[14px] font-semibold text-[#191B24] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                  />
                  <span className="text-[11px] text-[#424656] font-mono tabular-nums">
                    Ko&apos;rinishi: {formatMoneyUz(Number(proYearlyInput) || 0)}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="admin-biz-monthly" className="text-[13px] font-semibold text-[#191B24]">
                    Business — Oylik (so&apos;m)
                  </label>
                  <input
                    id="admin-biz-monthly"
                    type="number"
                    min={1000}
                    max={100000000}
                    step={500}
                    value={bizMonthlyInput}
                    onChange={(e) => setBizMonthlyInput(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 font-mono text-[14px] font-semibold text-[#191B24] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                  />
                  <span className="text-[11px] text-[#424656] font-mono tabular-nums">
                    Ko&apos;rinishi: {formatMoneyUz(Number(bizMonthlyInput) || 0)}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="admin-biz-yearly" className="text-[13px] font-semibold text-[#191B24]">
                    Business — Yillik (so&apos;m)
                  </label>
                  <input
                    id="admin-biz-yearly"
                    type="number"
                    min={1000}
                    max={100000000}
                    step={1000}
                    value={bizYearlyInput}
                    onChange={(e) => setBizYearlyInput(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[14px] bg-white/85 border border-[#C2C6D8]/70 font-mono text-[14px] font-semibold text-[#191B24] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                  />
                  <span className="text-[11px] text-[#424656] font-mono tabular-nums">
                    Ko&apos;rinishi: {formatMoneyUz(Number(bizYearlyInput) || 0)}
                  </span>
                </div>
              </div>

              {data.settings?.updated_at && (
                <p className="text-[11px] text-[#424656]">
                  Oxirgi yangilanish: {formatDateUz(data.settings.updated_at)}
                </p>
              )}

              <button
                type="submit"
                disabled={busyId === 'save-settings'}
                className="w-full h-12 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_-6px_rgba(0,80,203,0.45)] transition-colors"
              >
                {busyId === 'save-settings' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Direct Message Modal */}
      {dmTarget && (
        <div
          className="fixed inset-0 z-[80] bg-[#0F172A]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setDmTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-[#E2E8F0] p-5 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#0F172A]">
                Xabar: {dmTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setDmTarget(null)}
                className="w-8 h-8 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={4}
              value={dmText}
              onChange={(e) => setDmText(e.target.value)}
              placeholder="Foydalanuvchiga xabar yozing..."
              maxLength={3500}
              className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
            />
            <button
              type="button"
              disabled={busyId === 'dm' || !dmText.trim()}
              onClick={async () => {
                const res = await runAction(
                  'dm',
                  { action: 'send_dm', tg_user_id: dmTarget.tg_user_id, text: dmText.trim() },
                  'Xabar yuborildi.'
                );
                if (res?.ok) setDmTarget(null);
              }}
              className="w-full h-11 rounded-2xl bg-[#0050CB] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
              <span>Yuborish</span>
            </button>
          </div>
        </div>
      )}

      {/* Grant Plan Modal */}
      {grantTarget && (
        <div
          className="fixed inset-0 z-[80] bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4 mac-backdrop-enter"
          onClick={() => setGrantTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-[#E2E8F0] p-5 flex flex-col gap-4 mac-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#0F172A]">
                Tarif berish: {grantTarget.full_name}
              </h2>
              <button
                type="button"
                onClick={() => setGrantTarget(null)}
                className="w-8 h-8 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['free', 'pro', 'business'] as PlanId[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setGrantPlan(p)}
                  className={`h-10 rounded-xl text-[13px] font-semibold border uppercase ${
                    grantPlan === p
                      ? 'bg-[#0050CB] text-white border-[#0050CB]'
                      : 'bg-[#F8FAFC] text-[#0F172A] border-[#E2E8F0]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-semibold text-[#64748B]">Muddat (kun)</label>
              <div className="grid grid-cols-4 gap-2">
                {[7, 30, 90, 365].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setGrantDays(d)}
                    className={`h-9 rounded-xl text-[12px] font-semibold border ${
                      grantDays === d
                        ? 'bg-[#EEF0FF] text-[#0050CB] border-[#0050CB]'
                        : 'bg-white text-[#0F172A] border-[#E2E8F0]'
                    }`}
                  >
                    {d} kun
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={3650}
                value={grantDays}
                onChange={(e) => setGrantDays(Math.max(1, Number(e.target.value) || 1))}
                className="w-full h-10 px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] font-mono mt-1"
              />
            </div>
            <button
              type="button"
              disabled={busyId === 'grant'}
              onClick={async () => {
                const res = await runAction(
                  'grant',
                  {
                    action: 'grant_plan',
                    tg_user_id: grantTarget.tg_user_id,
                    plan: grantPlan,
                    days: grantDays,
                  },
                  `${grantPlan.toUpperCase()} (${grantDays} kun) berildi.`
                );
                if (res?.ok) setGrantTarget(null);
              }}
              className="w-full h-11 rounded-2xl bg-[#0050CB] text-white text-[14px] font-semibold disabled:opacity-60"
            >
              Faollashtirish
            </button>
          </div>
        </div>
      )}

      {/* Reject Payment Reason Modal */}
      {rejectTargetId && (
        <div
          className="fixed inset-0 z-[80] bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4 mac-backdrop-enter"
          onClick={() => setRejectTargetId(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-[#E2E8F0] p-5 flex flex-col gap-4 mac-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#0F172A]">
                To&apos;lovni rad etish
              </h2>
              <button
                type="button"
                onClick={() => setRejectTargetId(null)}
                className="w-8 h-8 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Sabab yozing (ixtiyoriy, masalan: summa mos kelmadi)..."
              maxLength={500}
              className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-none"
            />
            <button
              type="button"
              disabled={busyId === 'reject-modal'}
              onClick={async () => {
                const res = await runAction(
                  'reject-modal',
                  {
                    action: 'reject_payment',
                    payment_id: rejectTargetId,
                    reason: rejectReason.trim(),
                  },
                  "To'lov rad etildi."
                );
                if (res?.ok) setRejectTargetId(null);
              }}
              className="w-full h-11 rounded-2xl bg-[#DC2626] text-white text-[14px] font-semibold disabled:opacity-60 mac-press"
            >
              Rad etish
            </button>
          </div>
        </div>
      )}

      {/* Revoke Subscription Confirmation Modal */}
      {revokeTarget && (
        <div
          className="fixed inset-0 z-[80] bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4 mac-backdrop-enter"
          onClick={() => setRevokeTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-[#E2E8F0] p-5 flex flex-col gap-4 mac-modal-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#0F172A]">
                Obunani olib tashlash
              </h2>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="w-8 h-8 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[14px] text-[#475569] leading-relaxed">
              <b>{revokeTarget.full_name}</b> foydalanuvchisidan hozirgi{' '}
              <b className="uppercase">{revokeTarget.plan}</b> obunasini olib tashlashni tasdiqlaysizmi?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="h-11 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-[14px] font-semibold mac-press"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={busyId === 'revoke-modal'}
                onClick={async () => {
                  const res = await runAction(
                    'revoke-modal',
                    {
                      action: 'revoke_plan',
                      tg_user_id: revokeTarget.tg_user_id,
                    },
                    'Obuna olib tashlandi.'
                  );
                  if (res?.ok) setRevokeTarget(null);
                }}
                className="h-11 rounded-2xl bg-[#DC2626] text-white text-[14px] font-semibold disabled:opacity-60 mac-press"
              >
                {busyId === 'revoke-modal' ? 'Olib tashlanmoqda...' : 'Olib tashlash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
