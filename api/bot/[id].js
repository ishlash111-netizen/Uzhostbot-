import { getSupabase } from '../../lib/supabase.js';
import { decryptToken, safeEqual } from '../../lib/crypto.js';
import { parseJsonBody, sendJson } from '../../lib/auth.js';
import { getEffectivePlan, isPlanActive } from '../../lib/plans.js';
import { escapeHtml, getMasterBotUsername, sendMasterMessage, sendMessage } from '../../lib/telegram.js';

function buildReplyKeyboard(buttons) {
  if (!buttons || buttons.length === 0) return undefined;
  const rows = [];
  for (let i = 0; i < buttons.length; i += 2) {
    rows.push(buttons.slice(i, i + 2).map((b) => ({ text: b.label })));
  }
  return {
    keyboard: rows,
    resize_keyboard: true,
    is_persistent: true,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: "Faqat POST so'rov qabul qilinadi" });
  }

  const queryId = String(req.query?.id || '').trim();
  const urlMatch = String(req.url || '').match(/\/api\/bot\/([0-9a-f-]{36})/i);
  const botId = queryId || (urlMatch ? urlMatch[1] : '');

  if (!/^[0-9a-f-]{36}$/i.test(botId)) {
    return sendJson(res, 400, { error: "Noto'g'ri bot identifikatori" });
  }

  try {
    const supabase = getSupabase();

    const { data: bot, error } = await supabase
      .from('bots')
      .select('*, owners!inner(tg_user_id, plan, plan_expires_at, is_registered, is_banned)')
      .eq('id', botId)
      .maybeSingle();

    if (error || !bot) {
      if (error) console.error('Bot lookup error:', error);
      return sendJson(res, 404, { error: 'Bot topilmadi' });
    }

    const receivedSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '').trim();
    if (!safeEqual(receivedSecret, String(bot.webhook_secret || '').trim())) {
      return sendJson(res, 401, { error: "Ruxsat yo'q" });
    }

    const update = await parseJsonBody(req);
    const message = update.message;
    if (!message || !message.from) {
      return sendJson(res, 200, { ok: true });
    }

    const chatId = message.chat.id;
    const userId = Number(message.from.id);
    const owner = Array.isArray(bot.owners) ? bot.owners[0] : bot.owners;

    // Bot to'xtatilgan bo'lsa javob bermaydi
    if (!bot.is_active) {
      return sendJson(res, 200, { ok: true });
    }

    // Obuna / sinov muddati tekshiruvi
    if (!isPlanActive(owner)) {
      if (owner && userId === Number(owner.tg_user_id)) {
        await sendMasterMessage(
          owner.tg_user_id,
          `Sinov muddati tugadi, Pro tarifini tanlang.\n\nBot: <b>@${escapeHtml(bot.bot_username)}</b> hozircha javob berishni to'xtatdi (ma'lumotlar saqlanib qolgan).`
        );
      }
      return sendJson(res, 200, { ok: true });
    }

    // Foydalanuvchini bot_users ga saqlash (upsert)
    await supabase.from('bot_users').upsert(
      {
        bot_id: bot.id,
        tg_user_id: userId,
        first_name: message.from.first_name || null,
        username: message.from.username || null,
        is_blocked: false,
      },
      { onConflict: 'bot_id,tg_user_id' }
    );

    let botToken;
    try {
      botToken = decryptToken(bot.encrypted_token);
    } catch (decryptErr) {
      console.error('Bot token decrypt error:', decryptErr);
      return sendJson(res, 200, { ok: true });
    }

    const { data: buttons } = await supabase
      .from('buttons')
      .select('id, label, reply_text, sort_order')
      .eq('bot_id', bot.id)
      .order('sort_order', { ascending: true });

    const effective = getEffectivePlan(owner);
    const masterUsername = effective.config.showBranding ? await getMasterBotUsername() : '';
    const brandingSuffix = effective.config.showBranding && masterUsername
      ? `\n\n<i>Yaratilgan: @${escapeHtml(masterUsername)}</i>`
      : '';

    const text = String(message.text || '').trim();
    const keyboard = buildReplyKeyboard(buttons);

    if (text === '/start' || text.startsWith('/start ')) {
      const startBody = `${escapeHtml(bot.start_text || 'Assalomu alaykum!')}${brandingSuffix}`;
      await sendMessage(botToken, chatId, startBody, keyboard ? { reply_markup: keyboard } : {});
      return sendJson(res, 200, { ok: true });
    }

    const matched = (buttons || []).find((b) => b.label === text);
    if (matched) {
      const replyBody = `${escapeHtml(matched.reply_text || '')}${brandingSuffix}`;
      await sendMessage(botToken, chatId, replyBody, keyboard ? { reply_markup: keyboard } : {});
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('Tenant bot webhook error:', err);
    return sendJson(res, 200, { ok: true });
  }
}
