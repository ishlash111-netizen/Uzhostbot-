import { handleCors, parseJsonBody, sendJson } from '../lib/auth.js';
import { getSupabase } from '../lib/supabase.js';
import { escapeHtml, sendMasterMessage } from '../lib/telegram.js';

const UUID_REGEX = /^[0-9a-f-]{36}$/i;

function buildFallbackMiniApp(bot, buttons) {
  const cleanButtons = Array.isArray(buttons) ? buttons : [];
  return {
    title: bot.bot_name || `@${bot.bot_username}`,
    subtitle: String(bot.start_text || "Rasmiy Telegram Mini Ilova").split('\n')[0].slice(0, 120),
    accent_color: '#0050CB',
    cta_text: "So'rov qoldirish",
    items: cleanButtons.slice(0, 8).map((b) => ({
      title: String(b.label || '').slice(0, 60),
      price: '',
      description: String(b.reply_text || '').slice(0, 180),
    })),
  };
}

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const supabase = getSupabase();

  if (req.method === 'GET') {
    const botId = String(req.query?.id || '').trim();
    if (!UUID_REGEX.test(botId)) {
      return sendJson(res, 400, { error: "Noto'g'ri bot identifikatori" });
    }

    let { data: bot, error } = await supabase
      .from('bots')
      .select('id, bot_username, bot_name, start_text, ai_enabled, is_active, miniapp_config')
      .eq('id', botId)
      .maybeSingle();

    if (error) {
      const fallback = await supabase
        .from('bots')
        .select('id, bot_username, bot_name, start_text, is_active')
        .eq('id', botId)
        .maybeSingle();
      if (fallback.error) {
        return sendJson(res, 500, { error: "Ma'lumotni yuklab bo'lmadi" });
      }
      bot = fallback.data ? { ...fallback.data, ai_enabled: false, miniapp_config: null } : null;
    }

    if (!bot || !bot.is_active) {
      return sendJson(res, 404, { error: "Mini ilova topilmadi yoki vaqtincha to'xtatilgan" });
    }

    const { data: buttons } = await supabase
      .from('buttons')
      .select('id, label, reply_text, sort_order')
      .eq('bot_id', bot.id)
      .order('sort_order', { ascending: true });

    const miniapp =
      bot.miniapp_config && typeof bot.miniapp_config === 'object' && bot.miniapp_config.title
        ? bot.miniapp_config
        : buildFallbackMiniApp(bot, buttons || []);

    return sendJson(res, 200, {
      bot: {
        id: bot.id,
        bot_username: bot.bot_username,
        bot_name: bot.bot_name,
        start_text: bot.start_text,
        ai_enabled: Boolean(bot.ai_enabled),
      },
      miniapp,
      buttons: buttons || [],
    });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const botId = String(body.bot_id || '').trim();
    const customerName = String(body.name || '').trim().slice(0, 80);
    const customerPhone = String(body.phone || '').trim().slice(0, 40);
    const itemTitle = String(body.item_title || '').trim().slice(0, 120);
    const message = String(body.message || '').trim().slice(0, 600);

    if (!UUID_REGEX.test(botId)) {
      return sendJson(res, 400, { error: "Noto'g'ri bot identifikatori" });
    }
    if (!customerName && !customerPhone && !message) {
      return sendJson(res, 400, { error: "Ism yoki telefon raqamingizni kiriting" });
    }

    const { data: bot } = await supabase
      .from('bots')
      .select('id, owner_tg_id, bot_username, is_active')
      .eq('id', botId)
      .maybeSingle();

    if (!bot || !bot.is_active) {
      return sendJson(res, 404, { error: "Bot topilmadi yoki faol emas" });
    }

    const ownerText = [
      `🛒 <b>Mini Ilovadan yangi murojaat!</b> (@${escapeHtml(bot.bot_username)})`,
      '',
      itemTitle ? `📦 Tanlangan: <b>${escapeHtml(itemTitle)}</b>` : null,
      customerName ? `👤 Ism: <b>${escapeHtml(customerName)}</b>` : null,
      customerPhone ? `📱 Telefon: <code>${escapeHtml(customerPhone)}</code>` : null,
      message ? `💬 Izoh: ${escapeHtml(message)}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const sendRes = await sendMasterMessage(bot.owner_tg_id, ownerText);
    if (!sendRes?.ok) {
      return sendJson(res, 502, { error: "So'rovni yuborib bo'lmadi, bot egasiga to'g'ridan-to'g'ri yozing." });
    }

    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}
