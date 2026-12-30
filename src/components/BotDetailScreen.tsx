import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Pencil,
  ExternalLink,
  Check,
  Sparkles,
  Brain,
  Download,
  Globe,
} from 'lucide-react';
import type { BotButton, BotItem, UserProfile } from '../types';
import { api, ApiError } from '../lib/api';
import {
  getInitData,
  getTelegramWebApp,
  hapticError,
  hapticLight,
  hapticSuccess,
  openTelegramBotLink,
} from '../lib/telegram';

interface BotDetailScreenProps {
  bot: BotItem;
  user: UserProfile;
  isPreview: boolean;
  onBack: () => void;
  onBotUpdated: (bot: BotItem) => void;
  onBotDeleted: (botId: string) => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

type ModalType = null | 'start' | 'buttons' | 'broadcast' | 'ai' | 'miniapp' | 'delete';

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
  const [editingBtnId, setEditingBtnId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editReply, setEditReply] = useState('');

  // Rassilka
  const [broadcastText, setBroadcastText] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  // O'chirish
  const [deleting, setDeleting] = useState(false);

  // Groq AI
  const [aiEnabled, setAiEnabled] = useState(Boolean(bot.ai_enabled));
  const [aiPrompt, setAiPrompt] = useState(bot.ai_prompt ?? '');
  const [aiDescription, setAiDescription] = useState('');
  const [savingAi, setSavingAi] = useState(false);
  const [runningAiSetup, setRunningAiSetup] = useState(false);
  const [downloadingPy, setDownloadingPy] = useState(false);

  // Custom Mini App URL
  const [miniAppUrl, setMiniAppUrl] = useState(bot.miniapp_url ?? '');
  const [savingMiniApp, setSavingMiniApp] = useState(false);

  useEffect(() => {
    setMiniAppUrl(bot.miniapp_url ?? '');
  }, [bot.id, bot.miniapp_url]);

  const handleOpenBotMiniApp = () => {
    hapticLight();
    const saved = (bot.miniapp_url || '').trim();
    if (!saved) {
      setActiveModal('miniapp');
      return;
    }
    const tg = getTelegramWebApp();
    if (tg?.openLink) {
      tg.openLink(saved);
    } else {
      window.location.href = saved;
    }
  };

  const handleSaveMiniApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = miniAppUrl.trim();
    if (!raw) {
      onToast('error', "Sayt domeni yoki HTTPS havolani kiriting.");
      return;
    }
    setSavingMiniApp(true);
    try {
      const res = await api.updateBot(bot.id, { miniapp_url: raw });
      hapticSuccess();
      const updatedUrl = res.bot.miniapp_url || '';
      setMiniAppUrl(updatedUrl);
      onBotUpdated({ ...bot, ...res.bot, miniapp_url: updatedUrl });
      onToast('success', "Mini App domeni saqlandi!");
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : "Mini App saqlanmadi.");
    } finally {
      setSavingMiniApp(false);
    }
  };

  const handleRemoveMiniApp = async () => {
    setSavingMiniApp(true);
    try {
      const res = await api.updateBot(bot.id, { miniapp_url: '' });
      hapticSuccess();
      setMiniAppUrl('');
      onBotUpdated({ ...bot, ...res.bot, miniapp_url: '' });
      onToast('success', "Mini App botdan olib tashlandi.");
      setActiveModal(null);
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : "O'chirib bo'lmadi.");
    } finally {
      setSavingMiniApp(false);
    }
  };

  const handleDownloadAiogram = async () => {
    if (isPreview) {
      onToast('error', "aiogram kodini yuklab olish uchun Telegram Mini App ichida oching.");
      return;
    }
    hapticLight();
    setDownloadingPy(true);
    try {
      const res = await fetch(`/api/app/bots?action=export_aiogram&bot_id=${encodeURIComponent(bot.id)}`, {
        headers: { 'X-Telegram-Init-Data': getInitData() },
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.error || "Kodni yuklab bo'lmadi");
      }
      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `${bot.bot_username}_aiogram_bot.py`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
      hapticSuccess();
      onToast('success', `${bot.bot_username}_aiogram_bot.py yuklab olindi!`);
    } catch (err) {
      hapticError();
      onToast('error', err instanceof Error ? err.message : "aiogram kodini yuklab bo'lmadi.");
    } finally {
      setDownloadingPy(false);
    }
  };

  useEffect(() => {
    setStartText(bot.start_text ?? '');
    setAiEnabled(Boolean(bot.ai_enabled));
    setAiPrompt(bot.ai_prompt ?? '');
  }, [bot.start_text, bot.ai_enabled, bot.ai_prompt]);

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

  const handleSaveEditButton = async (id: string) => {
    if (!editLabel.trim() || !editReply.trim()) {
      onToast('error', 'Tugma nomi va javob matnini kiriting.');
      return;
    }
    setSavingBtn(true);
    try {
      const res = await api.updateButton(id, editLabel.trim(), editReply.trim());
      setButtons((prev) => prev.map((b) => (b.id === id ? res.button : b)));
      setEditingBtnId(null);
      hapticSuccess();
      onToast('success', 'Tugma yangilandi.');
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'Tugmani yangilab bo‘lmadi.');
    } finally {
      setSavingBtn(false);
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

  const handleSaveAiSettings = async (nextEnabled = aiEnabled) => {
    setSavingAi(true);
    try {
      const res = await api.updateBot(bot.id, {
        ai_enabled: nextEnabled,
        ai_prompt: aiPrompt.trim(),
      });
      setAiEnabled(Boolean(res.bot.ai_enabled));
      onBotUpdated({
        ...bot,
        ai_enabled: Boolean(res.bot.ai_enabled),
        ai_prompt: res.bot.ai_prompt ?? '',
      });
      hapticSuccess();
      onToast(
        'success',
        nextEnabled ? 'AI yordamchi sozlandi va yoqildi!' : "AI yordamchi o'chirildi."
      );
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'AI sozlamalarini saqlab bo‘lmadi.');
    } finally {
      setSavingAi(false);
    }
  };

  const handleRunAiSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiDescription.trim()) {
      onToast('error', 'Biznesingiz haqida 1 gap yozing.');
      return;
    }
    setRunningAiSetup(true);
    try {
      const res = await api.aiSetupBot(bot.id, aiDescription.trim());
      setStartText(res.start_text);
      setAiPrompt(res.ai_prompt);
      setAiEnabled(res.ai_enabled);
      setAiDescription('');
      onBotUpdated({
        ...bot,
        start_text: res.start_text,
        ai_prompt: res.ai_prompt,
        ai_enabled: res.ai_enabled,
        buttons_count: res.buttons_count,
      });
      if (!isPreview) {
        api.getButtons(bot.id).then((btnRes) => setButtons(btnRes.buttons)).catch(() => {});
      }
      hapticSuccess();
      onToast(
        'success',
        res.ai_columns_ready
          ? `AI botni sozladi! ${res.buttons_count} ta tugma yaratildi.`
          : `Tugmalar yaratildi (${res.buttons_count} ta). AI uchun SQL migratsiyani ishga tushiring.`
      );
    } catch (err) {
      hapticError();
      onToast('error', err instanceof ApiError ? err.message : 'AI sozlashda xatolik.');
    } finally {
      setRunningAiSetup(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Contextual Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label="Orqaga"
            onClick={onBack}
            className="w-10 h-10 rounded-full liquid-glass-soft flex items-center justify-center text-[#191B24] shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-mono text-[16px] font-bold text-[#191B24] truncate">
            @{bot.bot_username}
          </h1>
          <button
            type="button"
            aria-label="Telegramda ochish"
            onClick={() => openTelegramBotLink(bot.bot_username)}
            className="w-8 h-8 rounded-full bg-[#F2F3FF] text-[#0050CB] flex items-center justify-center shrink-0 hover:bg-[#0050CB] hover:text-white transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-[12px] font-semibold ${
              bot.is_active ? 'text-[#065F46]' : 'text-[#424656]'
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
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0050CB] focus-visible:ring-offset-2 ${
              bot.is_active ? 'bg-[#0050CB]' : 'bg-[#C2C6D8]'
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
        <div className="liquid-glass-card rounded-[20px] px-4 py-3.5 flex items-center gap-2.5">
          <Users className="w-5 h-5 text-[#0050CB] shrink-0" />
          <span className="font-mono text-[13px] font-bold text-[#191B24] tabular-nums">
            {bot.users_count} obunachi
          </span>
        </div>
        <div className="liquid-glass-card rounded-[20px] px-4 py-3.5 flex items-center gap-2.5">
          <MousePointerClick className="w-5 h-5 text-[#0050CB] shrink-0" />
          <span className="font-mono text-[13px] font-bold text-[#191B24] tabular-nums">
            {bot.buttons_count} tugma
          </span>
        </div>
      </section>

      {/* Inline Groq AI Auto-Setup Card */}
      <section aria-label="AI bilan sozlash">
        <form
          onSubmit={handleRunAiSetup}
          className="liquid-glass-card-featured rounded-[20px] p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-[#0050CB] text-white inline-flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </span>
              <h2 className="text-[14px] font-bold text-[#191B24] truncate">
                AI bilan sozlash (Groq)
              </h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                aiEnabled ? 'bg-[#D1FAE5] text-[#065F46]' : 'bg-[#ECEDFA] text-[#424656]'
              }`}
            >
              {aiEnabled ? 'AI YOQIQ' : "AI O'CHIQ"}
            </span>
          </div>
          <p className="text-[12px] text-[#424656] leading-relaxed">
            Botingiz nima qilishini oddiy o&apos;zbek tilida yozing — AI <code>/start</code> matni, tugmalar va javob qoidalarini avtomatik yaratadi.
          </p>
          <textarea
            rows={2}
            value={aiDescription}
            onChange={(e) => setAiDescription(e.target.value)}
            placeholder="Masalan: O'quv markazi boti. Ingliz tili 300 000 so'm, manzil Toshkent..."
            className="w-full p-3 rounded-[12px] bg-white/90 border border-[#C2C6D8]/70 text-[13px] text-[#191B24] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
          />
          <button
            type="submit"
            disabled={runningAiSetup}
            className="w-full h-10 rounded-[12px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 mac-press"
          >
            {runningAiSetup ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI yaratmoqda...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>AI bilan avtomatik yaratish</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Mini App & aiogram Export Row */}
      <section className="grid grid-cols-2 gap-3" aria-label="Mini ilova va aiogram kodi">
        <button
          type="button"
          onClick={() => {
            hapticLight();
            setActiveModal('miniapp');
          }}
          className="h-11 px-3 rounded-[16px] liquid-glass-card text-[#0050CB] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 mac-press"
        >
          <Globe className="w-4 h-4 shrink-0" />
          <span className="truncate">{bot.miniapp_url ? 'Mini App sozlash' : "Mini App qo'shish"}</span>
        </button>
        <button
          type="button"
          disabled={downloadingPy}
          onClick={handleDownloadAiogram}
          className="h-11 px-3 rounded-[16px] liquid-glass-card text-[#191B24] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 mac-press"
        >
          {downloadingPy ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <Download className="w-4 h-4 shrink-0" />
          )}
          <span className="truncate">aiogram (.py)</span>
        </button>
      </section>

      {/* Action Cards */}
      <section className="flex flex-col gap-3" aria-label="Bot sozlamalari">
        <button
          type="button"
          onClick={() => setActiveModal('start')}
          className="w-full text-left liquid-glass-card rounded-[20px] p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-[14px] bg-[#F2F3FF] text-[#0050CB] inline-flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-[#191B24]">
              /start matnini tahrirlash
            </span>
          </div>
          <ChevronRight className="w-5 h-5 text-[#424656] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('buttons')}
          className="w-full text-left liquid-glass-card rounded-[20px] p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-[14px] bg-[#F2F3FF] text-[#0050CB] inline-flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-[#191B24]">
              Tugmalar ({bot.buttons_count}/{user.limits.max_buttons})
            </span>
          </div>
          <ChevronRight className="w-5 h-5 text-[#424656] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('ai')}
          className="w-full text-left liquid-glass-card-featured rounded-[20px] p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-[14px] bg-[#0050CB] text-white inline-flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-semibold text-[#191B24]">
                  AI Yordamchi (Groq)
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    aiEnabled
                      ? 'bg-[#D1FAE5] text-[#065F46]'
                      : 'bg-[#ECEDFA] text-[#424656]'
                  }`}
                >
                  {aiEnabled ? 'YOQIQ' : "O'CHIQ"}
                </span>
              </div>
              <span className="text-[12px] text-[#424656]">
                1 gapdan avto-sozlash va aqlli javoblar
              </span>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#424656] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveModal('broadcast')}
          className="w-full text-left liquid-glass-card rounded-[20px] p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-[14px] bg-[#F2F3FF] text-[#0050CB] inline-flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-[#191B24]">
              Rassilka yuborish
            </span>
          </div>
          <ChevronRight className="w-5 h-5 text-[#424656] shrink-0" />
        </button>
      </section>

      {/* Destructive Action */}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => setActiveModal('delete')}
          className="w-full h-12 rounded-[14px] bg-[#FFDAD6] hover:bg-[#BA1A1A] text-[#93000A] hover:text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Trash2 className="w-[18px] h-[18px]" />
          <span>Botni o&apos;chirish</span>
        </button>
      </div>

      {/* Modals */}
      {activeModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-[#191B24]/45 backdrop-blur-xs flex items-end justify-center mac-backdrop-enter"
            onClick={() => setActiveModal(null)}
          >
            <div
              className="w-full max-w-md bg-[#F4F8FF]/98 backdrop-blur-2xl rounded-t-3xl border-t border-white px-5 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col gap-4 max-h-[88vh] overflow-y-auto shadow-[0_-16px_40px_rgba(0,60,180,0.16)] mac-sheet-enter"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="w-10 h-1 rounded-full bg-[#C2C6D8] mx-auto" />
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-bold text-[#191B24]">
                {activeModal === 'start' && '/start matnini tahrirlash'}
                {activeModal === 'buttons' && 'Tugmalar boshqaruvi'}
                {activeModal === 'broadcast' && 'Rassilka yuborish'}
                {activeModal === 'ai' && 'AI Yordamchi va Avto-sozlash'}
                {activeModal === 'miniapp' && 'Mini App (sayt / domen)'}
                {activeModal === 'delete' && "Botni o'chirish"}
              </h2>
              <button
                type="button"
                aria-label="Yopish"
                onClick={() => setActiveModal(null)}
                className="w-9 h-9 rounded-full bg-white/80 border border-white flex items-center justify-center text-[#424656]"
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
                  className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                />
                <button
                  type="submit"
                  disabled={savingStart}
                  className="w-full h-12 rounded-2xl bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2"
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
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#E2E8F0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                  />
                  <textarea
                    rows={2}
                    placeholder="Tugma bosilgandagi javob matni..."
                    value={newReply}
                    onChange={(e) => setNewReply(e.target.value)}
                    maxLength={3000}
                    className="w-full p-3 rounded-xl bg-white border border-[#E2E8F0] text-[14px] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                  />
                  <button
                    type="submit"
                    disabled={savingBtn}
                    className="w-full h-10 rounded-xl bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {savingBtn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>Tugma qo&apos;shish</span>
                  </button>
                </form>

                {loadingButtons ? (
                  <div className="py-6 flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-[#0050CB]" />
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
                        className="bg-white border border-[#E2E8F0] rounded-xl p-3 flex flex-col gap-2"
                      >
                        {editingBtnId === b.id ? (
                          <div className="flex flex-col gap-2">
                            <input
                              type="text"
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              maxLength={64}
                              className="w-full h-9 px-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                            />
                            <textarea
                              rows={2}
                              value={editReply}
                              onChange={(e) => setEditReply(e.target.value)}
                              maxLength={3000}
                              className="w-full p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingBtnId(null)}
                                className="h-8 px-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[12px] font-semibold text-[#64748B]"
                              >
                                Bekor
                              </button>
                              <button
                                type="button"
                                disabled={savingBtn}
                                onClick={() => handleSaveEditButton(b.id)}
                                className="h-8 px-3 rounded-lg bg-[#0050CB] text-white text-[12px] font-semibold inline-flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Saqlash</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[14px] font-semibold text-[#0F172A] truncate">
                                {b.label}
                              </p>
                              <p className="text-[12px] text-[#64748B] line-clamp-2 mt-0.5">
                                {b.reply_text}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label="Tahrirlash"
                                onClick={() => {
                                  setEditingBtnId(b.id);
                                  setEditLabel(b.label);
                                  setEditReply(b.reply_text);
                                }}
                                className="p-2 rounded-lg text-[#0050CB] hover:bg-[#EEF0FF]"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label="O'chirish"
                                onClick={() => handleDeleteButton(b.id)}
                                className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEE2E2]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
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
                <div className="flex flex-col gap-1">
                  <textarea
                    rows={4}
                    value={broadcastText}
                    onChange={(e) => setBroadcastText(e.target.value)}
                    placeholder="Rassilka matnini yozing..."
                    maxLength={3500}
                    className="w-full p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                  />
                  <span className="text-[11px] text-[#64748B] text-right tabular-nums">
                    {broadcastText.length} / 3500
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={sendingBroadcast}
                  className="w-full h-12 rounded-2xl bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2"
                >
                  {sendingBroadcast && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Yuborish</span>
                </button>
              </form>
            )}

            {activeModal === 'ai' && (
              <div className="flex flex-col gap-4">
                {/* Auto setup via Groq */}
                <form
                  onSubmit={handleRunAiSetup}
                  className="liquid-glass-card-featured rounded-[20px] p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#0050CB]" />
                    <span className="text-[14px] font-bold text-[#191B24]">
                      AI bilan avtomatik sozlash
                    </span>
                  </div>
                  <p className="text-[12px] text-[#424656] leading-relaxed">
                    Biznesingiz haqida 1 gap yozing — AI /start matni, tugmalar va AI yo&apos;riqnomani avtomatik yaratadi.
                  </p>
                  <textarea
                    rows={2}
                    value={aiDescription}
                    onChange={(e) => setAiDescription(e.target.value)}
                    placeholder="Masalan: Toshkentda gullar yetkazib berish do'koni, 24/7 ishlaymiz..."
                    className="w-full p-3 rounded-[12px] bg-white/90 border border-[#C2C6D8]/70 text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                  />
                  <button
                    type="submit"
                    disabled={runningAiSetup}
                    className="w-full h-10 rounded-[12px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {runningAiSetup ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>AI yaratmoqda...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Avtomatik yaratish</span>
                      </>
                    )}
                  </button>
                </form>

                {/* Manual AI Toggle & System Prompt */}
                <div className="liquid-glass-card rounded-[20px] p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Brain className="w-4 h-4 text-[#0050CB]" />
                      <span className="text-[14px] font-semibold text-[#191B24]">
                        AI javob berish
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={aiEnabled}
                      disabled={savingAi}
                      onClick={() => handleSaveAiSettings(!aiEnabled)}
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        aiEnabled ? 'bg-[#0050CB]' : 'bg-[#C2C6D8]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                          aiEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <textarea
                    rows={4}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="AI yo'riqnomasi: kompaniya haqida, narxlar, manzil va ish vaqtini yozing..."
                    maxLength={2500}
                    className="w-full p-3 rounded-[12px] bg-white/90 border border-[#C2C6D8]/70 text-[13px] focus:outline-none focus:ring-2 focus:ring-[#0050CB] resize-none"
                  />
                  <button
                    type="button"
                    disabled={savingAi}
                    onClick={() => handleSaveAiSettings(aiEnabled)}
                    className="w-full h-10 rounded-[12px] bg-white/90 border border-[#C2C6D8]/70 hover:bg-white text-[#0050CB] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {savingAi && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>AI yo&apos;riqnomani saqlash</span>
                  </button>
                </div>
              </div>
            )}

            {activeModal === 'miniapp' && (
              <form onSubmit={handleSaveMiniApp} className="flex flex-col gap-4">
                <p className="text-[13px] text-[#424656] leading-relaxed">
                  Bot avtomatik Mini App qo&apos;shmaydi. O&apos;zingizning sayt domeni yoki HTTPS havolasini kiriting — botdagi <strong>Mini Ilovani ochish</strong> va menyu tugmasi aynan shu saytni ochadi.
                </p>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="bot-miniapp-url" className="text-[13px] font-semibold text-[#191B24]">
                    Sayt domeni yoki HTTPS havola
                  </label>
                  <input
                    id="bot-miniapp-url"
                    type="text"
                    value={miniAppUrl}
                    onChange={(e) => setMiniAppUrl(e.target.value)}
                    placeholder="myshop.uz yoki https://myshop.uz/menu"
                    autoComplete="off"
                    className="w-full h-11 px-3.5 rounded-[14px] bg-white/90 border border-[#C2C6D8]/70 font-mono text-[13px] text-[#191B24] placeholder:text-[#727687] focus:outline-none focus:ring-2 focus:ring-[#0050CB]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingMiniApp}
                  className="w-full h-11 rounded-[14px] bg-[#0050CB] hover:bg-[#0066FF] disabled:opacity-60 text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2"
                >
                  {savingMiniApp && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Saqlash va ulash</span>
                </button>
                {bot.miniapp_url && (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={handleOpenBotMiniApp}
                      className="h-10 rounded-[12px] bg-white border border-[#C2C6D8]/70 text-[#0050CB] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Ochish</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingMiniApp}
                      onClick={handleRemoveMiniApp}
                      className="h-10 rounded-[12px] bg-[#FFDAD6] text-[#93000A] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>O&apos;chirish</span>
                    </button>
                  </div>
                )}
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
          </div>,
          document.body
        )}
    </div>
  );
}
