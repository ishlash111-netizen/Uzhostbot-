import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Users,
  MousePointerClick,
  FileText,
  LayoutGrid,
  Megaphone,
  Trash2,
  Plus,
  Loader2,
  X,
} from 'lucide-react';
import type { BotButton, BotItem, UserProfile } from '../types';
import { api, ApiError } from '../lib/api';
import { hapticError, hapticLight, hapticSuccess } from '../lib/telegram';

interface BotDetailScreenProps {
  bot: BotItem;
  user: UserProfile;
  isPreview: boolean;
  onBack: () => void;
  onBotUpdated: (bot: BotItem) => void;
  onBotDeleted: (botId: string) => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

type ModalType = null | 'start' | 'buttons' | 'broadcast' | 'delete';

export function BotDetailScreen({
  bot,
  user,
  isPreview,
  onBack,
  onBotUpdated,
  onBotDeleted,
  onToast,
}: BotDetailScreenProps) {
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [toggling, setToggling] = useState(false);

  // /start matn
  const [startText, setStartText] = useState(bot.start_text ?? '');
  const [savingStart, setSavingStart] = useState(false);

  // Tugmalar
  const [buttons, setButtons] = useState<BotButton[]>([]);
  const [loadingButtons, setLoadingButtons] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newReply, setNewReply] = useState('');
  const [savingBtn, setSavingBtn] = useState(false);

  // Rassilka
  const [broadcastText, setBroadcastText] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // O'chirish
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setStartText(bot.start_text ?? '');
  }, [bot.start_text]);

  useEffect(() => {
    if (activeModal === 'buttons' && !isPreview) {
      setLoadingButtons(true);
      api
        .getButtons(bot.id)
        .then((res) => setButtons(res.buttons))
        .catch(() => onToast('error', 'Tugmalarni yuklab bo‘lmadi.'))
        .finally(() => setLoadingButtons(false));
    }
  }, [activeModal, bot.id, isPreview, onToast]);

  const handleToggleActive = async () => {
    if (isPreview) {
      onBotUpdated({ ...bot, is_active: !bot.is_active });
      return;
    }
    hapticLight();
    setToggling(true);
    try {
      const nextState = !bot.is_active;
      const res = await api.updateBot(bot.id, { is_active: nextState });
      onBotUpdated({ ...bot, is_active: res.bot.is_active });
      hapticSuccess();
      onToast('success', nextState ? 'Bot faollashtirildi.' : "Bot vaqtincha to'xtatildi.");
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Holatni o‘zgartirib bo‘lmadi.');
    } finally {
      setToggling(false);
    }
  };

  const handleSaveStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startText.trim()) {
      onToast('error', '/start matnini kiriting.');
      return;
    }
    setSavingStart(true);
    try {
      const res = await api.updateBot(bot.id, { start_text: startText.trim() });
      onBotUpdated({ ...bot, start_text: res.bot.start_text });
      hapticSuccess();
      setActiveModal(null);
      onToast('success', '/start matni saqlandi.');
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setSavingStart(false);
    }
  };

  const handleAddButton = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || !newReply.trim()) {
      onToast('error', 'Tugma nomi va javob matnini kiriting.');
      return;
    }
    setSavingBtn(true);
    try {
      const res = await api.createButton(bot.id, newLabel.trim(), newReply.trim());
      const updated = [...buttons, res.button];
      setButtons(updated);
      onBotUpdated({ ...bot, buttons_count: updated.length });
      setNewLabel('');
      setNewReply('');
      hapticSuccess();
      onToast('success', "Tugma qo'shildi.");
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : "Tugma qo'shishda xatolik.");
    } finally {
      setSavingBtn(false);
    }
  };

  const handleDeleteButton = async (id: string) => {
    try {
      await api.deleteButton(id);
      const updated = buttons.filter((b) => b.id !== id);
      setButtons(updated);
      onBotUpdated({ ...bot, buttons_count: updated.length });
      hapticSuccess();
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : "Tugmani o'chirib bo'lmadi.");
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastText.trim()) {
      onToast('error', 'Rassilka matnini kiriting.');
      return;
    }
    setSendingBroadcast(true);
    try {
      const res = await api.broadcast(bot.id, broadcastText.trim());
      hapticSuccess();
      setBroadcastText('');
      setActiveModal(null);
      onToast(
        'success',
        `Yuborildi: ${res.sent} ta • Bloklagan: ${res.blocked} ta`
      );
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Rassilka yuborishda xatolik.');
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleDeleteBot = async () => {
    setDeleting(true);
    try {
      await api.deleteBot(bot.id);
      hapticSuccess();
      onBotDeleted(bot.id);
      onToast('success', `@${bot.bot_username} o'chirildi.`);
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : "Botni o'chirishda xatolik.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Contextual Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label="Orqaga"
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#F1F5F9] flex items-center justify-center text-[#0F172A] shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-mono text-[16px] font-semibold text-[#0F172A] truncate">
            @{bot.bot_username}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-[12px] font-semibold ${
              bot.is_active ? 'text-[#15803D]' : 'text-[#64748B]'
            }`}
          >
            {bot.is_active ? 'Faol' : "To'xtatilgan"}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={bot.is_active}
            aria-label="Bot holati"
            disabled={toggling}
            onClick={handleToggleActive}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${
              bot.is_active ? 'bg-[#2563EB]' : 'bg-[#CBD5E1]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                bot.is_active ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </header>

      {/* Metrics */}
      <section className="grid grid-cols-2 gap-3" aria-label="Bot statistikasi">
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl px-4 py-3.5 flex items-center gap-2.5">
          <Users className="w-5 h-5 text-[#2563EB] shrink-0" />
          <span className="text-[13px] font-semibold text-[#0F172A] tabular-nums">
            {bot.users_count} obunachi
          </span>
        </div>
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl px-4 py-3.5 flex items-center gap-2.5">
          <MousePointerClick className="w-5 h-5 text-[#2563EB] shrink-0" />
          <span className="text-[13px] font-semibold text-[#0F172A] tabular-nums">
            {bot.buttons_count} tugma
          </span>
        </div>
      </section>

      {/* Action Cards */}
      <section className="flex flex-col gap-3" aria-label="Bot sozlamalari">
        <button
          type="button"
          onClick={() => setActiveModal('start')}
          className="w-full text-left bg-white border border-[#E2E8F0] rounded-2xl p-4 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#2563EB] inline-flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-[#0F172A]">
              /start matnini tahrirlash
            </span>
          </div>
          <ChevronRight className="w-5 h-5 text-[#64748B] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('buttons')}
          className="w-full text-left bg-white border border-[#E2E8F0] rounded-2xl p-4 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#2563EB] inline-flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-[#0F172A]">
              Tugmalar ({bot.buttons_count}/{user.limits.max_buttons})
            </span>
          </div>
          <ChevronRight className="w-5 h-5 text-[#64748B] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('broadcast')}
          className="w-full text-left bg-white border border-[#E2E8F0] rounded-2xl p-4 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#EEF0FF] text-[#2563EB] inline-flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-[#0F172A]">
              Rassilka yuborish
            </span>
          </div>
          <ChevronRight className="w-5 h-5 text-[#64748B] shrink-0" />
        </button>
      </section>

      {/* Destructive Action */}
      <div className="pt-4">
        <button
          type="button"
          onClick={() => setActiveModal('delete')}
          className="w-full h-12 rounded-2xl bg-[#FEE2E2] hover:bg-[#DC2626] text-[#B91C1C] hover:text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Trash2 className="w-[18px] h-[18px]" />
          <span>Botni o&apos;chirish</span>
        </button>
      </div>

      {/* Modals */}
      {activeModal && (
        <div
          className="fixed inset-0 z-[70] bg-[#0F172A]/45 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl border-t border-[#E2E8F0] p-5 pb-8 flex flex-col gap-4 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#0F172A]">
                {activeModal === 'start' && '/start matnini tahrirlash'}
                {activeModal === 'buttons' && 'Tugmalar boshqaruvi'}
                {activeModal === 'broadcast' && 'Rassilka yuborish'}
                {activeModal === 'delete' && "Botni o'chirish"}
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={() => setActiveModal(null)}
                className="w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#64748B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeModal === 'start' && (
              <form onSubmit={handleSaveStart} className="flex flex-col gap-4">
                <textarea
                  rows={5}
                  value={startText ?? ''}
                  onChange={(e) => setStartText(e.target.value)}
                  className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-none"
                />
                <button
                  type="submit"
                  disabled={savingStart}
                  className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2"
                >
                  {savingStart && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Saqlash</span>
                </button>
              </form>
            )}

            {activeModal === 'buttons' && (
              <div className="flex flex-col gap-4">
                <form onSubmit={handleAddButton} className="flex flex-col gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-3.5">
                  <input
                    type="text"
                    placeholder="Tugma nomi (masalan: Narxlar)"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    maxLength={64}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#E2E8F0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                  <textarea
                    rows={2}
                    placeholder="Tugma bosilgandagi javob matni..."
                    value={newReply}
                    onChange={(e) => setNewReply(e.target.value)}
                    maxLength={3000}
                    className="w-full p-3 rounded-xl bg-white border border-[#E2E8F0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-none"
                  />
                  <button
                    type="submit"
                    disabled={savingBtn}
                    className="w-full h-10 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {savingBtn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>Tugma qo&apos;shish</span>
                  </button>
                </form>

                {loadingButtons ? (
                  <div className="py-6 flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
                  </div>
                ) : buttons.length === 0 ? (
                  <p className="text-[13px] text-[#64748B] text-center py-4">
                    Hozircha tugmalar qo&apos;shilmagan.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {buttons.map((b) => (
                      <div
                        key={b.id}
                        className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#0F172A] truncate">
                            {b.label}
                          </p>
                          <p className="text-[12px] text-[#64748B] line-clamp-2 mt-0.5">
                            {b.reply_text}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="O'chirish"
                          onClick={() => handleDeleteButton(b.id)}
                          className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2] shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeModal === 'broadcast' && (
              <form onSubmit={handleSendBroadcast} className="flex flex-col gap-4">
                <p className="text-[13px] text-[#64748B] leading-relaxed">
                  Xabar @{bot.bot_username} botining barcha faol obunachilariga yuboriladi.
                  {user.effective_plan === 'free' && ' Free tarifida haftasiga 1 marta.'}
                </p>
                <textarea
                  rows={4}
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  placeholder="Rassilka matnini yozing..."
                  maxLength={3500}
                  className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-none"
                />
                <button
                  type="submit"
                  disabled={sendingBroadcast}
                  className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2"
                >
                  {sendingBroadcast && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Yuborish</span>
                </button>
              </form>
            )}

            {activeModal === 'delete' && (
              <div className="flex flex-col gap-4">
                <p className="text-[14px] text-[#64748B] leading-relaxed">
                  <strong className="font-mono text-[#0F172A]">@{bot.bot_username}</strong> boti webhookdan uziladi va barcha tugmalari hamda statistikasi o&apos;chiriladi.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="h-11 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#0F172A] text-[14px] font-semibold"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteBot}
                    className="h-11 rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>O&apos;chirish</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
