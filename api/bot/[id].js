import { getSupabase } from '../../lib/supabase.js';
import { decryptToken, safeEqual } from '../../lib/crypto.js';
import { parseJsonBody, sendJson } from '../../lib/auth.js';
import { getEffectivePlan, isPlanActive } from '../../lib/plans.js';
import { askGroq } from '../../lib/groq.js';
import {
  answerCallbackQuery,
  escapeHtml,
  getMasterBotUsername,
  sendMasterMessage,
  sendMessage,
} from '../../lib/telegram.js';

function getAppUrl(req) {
  const raw = String(process.env.APP_URL || '').trim();
  if (raw) {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return withScheme.replace(/\/+$/, '');
  }
  if (req?.headers) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    const proto = String(req.headers['x-forwarded-proto'] || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const safeProto = proto === 'http' ? 'http' : 'https';
    if (host && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) {
      return `${safeProto}://${host}`;
    }
  }
  return 'https://bothost-uz-app.vercel.app';
}

function buildInlineKeyboard(buttons, miniAppUrl = '') {
  const rows = [];
  if (miniAppUrl && /^https:\/\//i.test(miniAppUrl)) {
    rows.push([
      {
        text: '📱 Mini Ilovani ochish',
        web_app: { url: miniAppUrl },
      },
    ]);
  }
  if (buttons && buttons.length > 0) {
    for (let i = 0; i < buttons.length; i += 2) {
      rows.push(
        buttons.slice(i, i + 2).map((b) => ({
          text: b.label,
          callback_data: `btn:${b.id}`,
        }))
      );
    }
  }
  return rows.length > 0 ? { inline_keyboard: rows } : undefined;
}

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
      return sendJson(res, 200, { ok: true });
    }

    const receivedSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '').trim();
    if (!safeEqual(receivedSecret, String(bot.webhook_secret || '').trim())) {
      return sendJson(res, 401, { error: "Ruxsat yo'q" });
    }

    if (!bot.is_active) {
      return sendJson(res, 200, { ok: true });
    }

    const owner = Array.isArray(bot.owners) ? bot.owners[0] : bot.owners;
    const update = await parseJsonBody(req);

    // Tokenni faqat xotirada ochamiz (hech qachon log qilmaymiz)
    let botToken;
    try {
      botToken = decryptToken(bot.encrypted_token);
    } catch (decryptErr) {
      console.error('Bot token decrypt error:', decryptErr instanceof Error ? decryptErr.message : 'decrypt');
      return sendJson(res, 200, { ok: true });
    }

    // 1. Inline tugma bosilganda (callback_query)
    if (update.callback_query) {
      const cq = update.callback_query;
      const cqChatId = cq.message?.chat?.id;
      const cqData = String(cq.data || '');

      await answerCallbackQuery(botToken, cq.id).catch(() => {});

      if (!cqChatId || !isPlanActive(owner)) {
        return sendJson(res, 200, { ok: true });
      }

      const rawBtnId = cqData.startsWith('btn:') ? cqData.slice(4) : cqData;
      const { data: buttons } = await supabase
        .from('buttons')
        .select('id, label, reply_text, sort_order')
        .eq('bot_id', bot.id)
        .order('sort_order', { ascending: true });

      const matched = (buttons || []).find((b) => String(b.id) === rawBtnId);
      if (matched) {
        const effective = getEffectivePlan(owner);
        const masterUsername = effective.config.showBranding ? await getMasterBotUsername() : '';
        const brandingSuffix = effective.config.showBranding && masterUsername
          ? `\n\n<i>Yaratilgan: @${escapeHtml(masterUsername)}</i>`
          : '';
        await sendMessage(
          botToken,
          cqChatId,
          `${escapeHtml(matched.reply_text || '')}${brandingSuffix}`
        );
      }

      return sendJson(res, 200, { ok: true });
    }

    // 2. Oddiy xabar (message)
    const message = update.message;
    if (!message || !message.from) {
      return sendJson(res, 200, { ok: true });
    }

    const chatId = message.chat.id;
    const userId = Number(message.from.id);

    // Obuna / sinov muddati tekshiruvi
    if (!isPlanActive(owner)) {
      if (owner && userId === Number(owner.tg_user_id)) {
        await sendMasterMessage(
          owner.tg_user_id,
          `⏳ Sinov muddati tugadi, Pro tarifini tanlang.\n\nBot: <b>@${escapeHtml(bot.bot_username)}</b> hozircha javob berishni to'xtatdi (ma'lumotlar saqlanib qolgan).`
        );
      }
      return sendJson(res, 200, { ok: true });
    }

    // Foydalanuvchini bot_users ga saqlash (non-blocking)
    try {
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
    } catch {
      // safe ignore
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
    const miniAppUrl = `${getAppUrl(req)}/b/${bot.id}`;
    const inlineKeyboard = buildInlineKeyboard(buttons, miniAppUrl);
    const replyKeyboard = buildReplyKeyboard(buttons);

    if (text === '/start' || text.startsWith('/start ')) {
      const startBody = `${escapeHtml(bot.start_text || 'Assalomu alaykum! Botga xush kelibsiz.')}${brandingSuffix}`;
      await sendMessage(
        botToken,
        chatId,
        startBody,
        inlineKeyboard ? { reply_markup: inlineKeyboard } : {}
      );
      return sendJson(res, 200, { ok: true });
    }

    // Tugma matni bo'yicha javob (avvalgi reply keyboard mosligi)
    const matched = (buttons || []).find((b) => b.label === text);
    if (matched) {
      const replyBody = `${escapeHtml(matched.reply_text || '')}${brandingSuffix}`;
      await sendMessage(
        botToken,
        chatId,
        replyBody,
        replyKeyboard ? { reply_markup: replyKeyboard } : {}
      );
      return sendJson(res, 200, { ok: true });
    }

    // Groq AI yordamchi javobi (yoqilgan va prompt kiritilgan bo'lsa)
    if (bot.ai_enabled && bot.ai_prompt && text) {
      const aiReply = await askGroq(bot.ai_prompt, text);
      await sendMessage(botToken, chatId, `${escapeHtml(aiReply)}${brandingSuffix}`);
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('Tenant bot webhook error:', err instanceof Error ? err.message : err);
    return sendJson(res, 200, { ok: true });
  }
}
