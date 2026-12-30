import { getSupabase } from '../lib/supabase.js';
import { decryptToken, encryptToken, generateWebhookSecret, safeEqual } from '../lib/crypto.js';
import { getAdminTgIds, isAdminTgId, parseJsonBody, sendJson } from '../lib/auth.js';
import { calculateExtendedExpiry, formatMoney, getEffectivePlan, getPlanConfig } from '../lib/plans.js';
import { generateBotConfig, isGroqConfigured } from '../lib/groq.js';
import { generateAiogramBotPy } from '../lib/aiogramGen.js';
import {
  answerCallbackQuery,
  callTelegram,
  copyMessage,
  deleteWebhook,
  editMessageCaption,
  editMessageText,
  escapeHtml,
  extractUrlFromText,
  getCustomMiniAppUrl,
  getMe,
  normalizeMiniAppUrl,
  sendBotSticker,
  sendDocumentBuffer,
  sendMessage,
  sendPhoto,
  setWebhook,
  syncBotMenuButton,
} from '../lib/telegram.js';

const BOT_TOKEN_REGEX = /^\d{6,14}:[A-Za-z0-9_-]{30,50}$/;

async function getUserState(supabase, chatId) {
  try {
    const { data, error } = await supabase
      .from('user_states')
      .select('chat_id, step, selected_bot_id')
      .eq('chat_id', Number(chatId))
      .maybeSingle();
    if (error) return { step: 'idle', selected_bot_id: null, missingTable: true };
    return data || { step: 'idle', selected_bot_id: null, missingTable: false };
  } catch {
    return { step: 'idle', selected_bot_id: null, missingTable: true };
  }
}

async function setUserState(supabase, chatId, step, selectedBotId = null) {
  const { error } = await supabase.from('user_states').upsert(
    {
      chat_id: Number(chatId),
      step,
      selected_bot_id: selectedBotId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'chat_id' }
  );
  if (error) {
    console.error('setUserState error:', error.message);
    return false;
  }
  return true;
}

async function resetUserState(supabase, chatId) {
  await supabase
    .from('user_states')
    .upsert(
      {
        chat_id: Number(chatId),
        step: 'idle',
        selected_bot_id: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chat_id' }
    );
}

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

async function checkDatabaseOk() {
  try {
    const supabase = getSupabase();
    const { error } = await supabase.from('owners').select('id', { count: 'exact', head: true });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'DB xatoligi' };
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const expectedSecret = String(process.env.MASTER_WEBHOOK_SECRET || '').trim();
    let setupParam = String(req.query?.setup || '').trim();
    if (!setupParam && req.url) {
      try {
        setupParam = new URL(req.url, 'https://localhost').searchParams.get('setup')?.trim() || '';
      } catch {
        setupParam = '';
      }
    }

    if (setupParam) {
      if (!expectedSecret || !safeEqual(setupParam, expectedSecret)) {
        return sendJson(res, 401, { ok: false, error: "setup kaliti MASTER_WEBHOOK_SECRET ga mos kelmadi" });
      }
      const token = String(process.env.MASTER_BOT_TOKEN || '').trim();
      if (!token) {
        return sendJson(res, 500, { ok: false, error: 'MASTER_BOT_TOKEN sozlanmagan' });
      }
      const webhookUrl = `${getAppUrl()}/api/master`;
      try {
        const [meRes, hookRes, infoRes, menuRes, cmdRes, dbCheck] = await Promise.all([
          getMe(token),
          setWebhook(token, webhookUrl, expectedSecret),
          callTelegram(token, 'getWebhookInfo'),
          callTelegram(token, 'setChatMenuButton', {
            menu_button: {
              type: 'web_app',
              text: '🚀 BotHost Uz',
              web_app: { url: getAppUrl() },
            },
          }),
          callTelegram(token, 'setMyCommands', {
            commands: [
              { command: 'start', description: '🚀 Botni ishga tushirish' },
              { command: 'status', description: '📊 Tarif va botlar holati' },
              { command: 'help', description: "📖 Yordam va qo'llanma" },
              { command: 'support', description: "📩 Admin bilan bog'lanish" },
              { command: 'id', description: '🆔 Telegram ID ni bilish' },
            ],
          }),
          checkDatabaseOk(),
        ]);
        return sendJson(res, 200, {
          ok: Boolean(meRes.ok && hookRes.ok),
          bot_username: meRes.result?.username || null,
          get_me_ok: Boolean(meRes.ok),
          get_me_error: meRes.ok ? null : meRes.description || 'Token xato',
          set_webhook_ok: Boolean(hookRes.ok),
          set_webhook_error: hookRes.ok ? null : hookRes.description || 'Webhook ulanmadi',
          menu_button_ok: Boolean(menuRes?.ok),
          commands_ok: Boolean(cmdRes?.ok),
          webhook_url: infoRes.result?.url || null,
          pending_update_count: infoRes.result?.pending_update_count ?? null,
          last_error_message: infoRes.result?.last_error_message || null,
          database_ok: dbCheck.ok,
          database_error: dbCheck.ok ? null : dbCheck.error,
          encryption_key_ok: /^[0-9a-fA-F]{64}$/.test(String(process.env.ENCRYPTION_KEY || '').trim()),
        });
      } catch (err) {
        return sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : "Avto-sozlashda xatolik",
        });
      }
    }

    const dbCheck = await checkDatabaseOk();
    const rawAppUrl = String(process.env.APP_URL || '').trim();
    return sendJson(res, 200, {
      ok: true,
      service: 'BotHost Uz Master Webhook',
      configured: {
        master_bot_token: Boolean(String(process.env.MASTER_BOT_TOKEN || '').trim()),
        master_webhook_secret: Boolean(expectedSecret),
        admin_tg_id: getAdminTgIds().length > 0,
        admins_count: getAdminTgIds().length,
        supabase_url: Boolean(String(process.env.SUPABASE_URL || '').trim()),
        supabase_service_role_key: Boolean(String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()),
        encryption_key: /^[0-9a-fA-F]{64}$/.test(String(process.env.ENCRYPTION_KEY || '').trim()),
        app_url: Boolean(rawAppUrl),
        app_url_valid: /^https:\/\//i.test(getAppUrl()),
        groq_ai: isGroqConfigured(),
        database_ok: dbCheck.ok,
      },
      database_error: dbCheck.ok ? null : dbCheck.error,
    });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: "Faqat POST so'rov qabul qilinadi" });
  }

  const expectedSecret = String(process.env.MASTER_WEBHOOK_SECRET || '').trim();
  const receivedSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '').trim();
  if (!expectedSecret || !safeEqual(receivedSecret, expectedSecret)) {
    console.error('Master webhook secret mismatch:', {
      hasExpected: Boolean(expectedSecret),
      hasReceived: Boolean(receivedSecret),
    });
    return sendJson(res, 401, { error: "Ruxsat yo'q: secret_token mos kelmadi" });
  }

  const token = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (!token) {
    return sendJson(res, 500, { error: 'MASTER_BOT_TOKEN sozlanmagan' });
  }

  try {
    const update = await parseJsonBody(req);
    const supabase = getSupabase();

    // Callback tugmalar: admin to'lovni tasdiqlash / rad etish
    if (update.callback_query) {
      await handleCallbackQuery(token, supabase, update.callback_query);
      return sendJson(res, 200, { ok: true });
    }

    const message = update.message;
    if (!message || !message.from) {
      return sendJson(res, 200, { ok: true });
    }

    const senderId = Number(message.from.id);
    const chatId = message.chat.id;
    const fullName = [message.from.first_name, message.from.last_name].filter(Boolean).join(' ').trim() || 'Foydalanuvchi';
    const username = message.from.username || null;
    const text = String(message.text || '').trim();

    // Foydalanuvchini topish yoki yaratish
    let { data: owner, error: findErr } = await supabase
      .from('owners')
      .select('*')
      .eq('tg_user_id', senderId)
      .maybeSingle();

    if (findErr) {
      console.error('Master webhook owner lookup error:', findErr);
    }

    if (!owner) {
      const { data: created, error: insertErr } = await supabase
        .from('owners')
        .insert({
          tg_user_id: senderId,
          full_name: fullName,
          username,
          is_registered: false,
          plan: 'free',
          plan_expires_at: null,
        })
        .select('*')
        .single();
      if (insertErr) {
        console.error('Master webhook owner insert error:', insertErr);
      }
      owner = created;
    }

    if (owner?.is_banned && !isAdminTgId(senderId)) {
      await sendMessage(
        token,
        chatId,
        "🚫 <b>Hisobingiz vaqtincha bloklangan.</b>\n\nQo'shimcha ma'lumot olish uchun platforma administratoriga murojaat qiling."
      );
      return sendJson(res, 200, { ok: true });
    }

    // 1. /admin buyrug'i — faqat ADMIN_TG_ID uchun
    if (/^\/admin(@\w+)?(\s|$)/i.test(text)) {
      if (!isAdminTgId(senderId)) {
        await sendMessage(
          token,
          chatId,
          "🔒 <b>Ruxsat yo'q!</b>\nBu bo'lim faqat platforma administratori uchun yopiq."
        );
        return sendJson(res, 200, { ok: true });
      }
      const adminUrl = `${getAppUrl()}/admin`;
      const [
        { count: usersCount },
        { count: botsCount },
        { count: pendingPayCount },
        { count: newReqCount },
      ] = await Promise.all([
        supabase.from('owners').select('id', { count: 'exact', head: true }),
        supabase.from('bots').select('id', { count: 'exact', head: true }),
        supabase.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('bot_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      ]);

      await sendBotSticker(token, chatId, 'admin');
      await sendMessage(
        token,
        chatId,
        [
          "🛡️ <b>BotHost Uz — Admin Panel</b>",
          "",
          "📊 <b>Tezkor statistika:</b>",
          `👥 Foydalanuvchilar: <b>${usersCount || 0}</b>`,
          `🤖 Ulangan botlar: <b>${botsCount || 0}</b>`,
          `💳 Kutilayotgan to'lovlar: <b>${pendingPayCount || 0}</b>`,
          `📁 Yangi fayl arizalari: <b>${newReqCount || 0}</b>`,
          "",
          "👇 Boshqaruv panelini quyidagi tugma orqali oching:",
        ].join('\n'),
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: '🛡️ Admin panelni ochish',
                  web_app: { url: adminUrl },
                },
              ],
            ],
          },
        }
      );
      return sendJson(res, 200, { ok: true });
    }

    // /id buyrug'i
    if (/^\/id(@\w+)?(\s|$)/i.test(text)) {
      await sendMessage(
        token,
        chatId,
        `🆔 <b>Sizning Telegram ID:</b> <code>${senderId}</code>\n👤 Ism: <b>${escapeHtml(fullName)}</b>`
      );
      return sendJson(res, 200, { ok: true });
    }

    // /status buyrug'i
    if (/^\/status(@\w+)?(\s|$)/i.test(text)) {
      const effective = getEffectivePlan(owner);
      const { count: botsCount } = await supabase
        .from('bots')
        .select('id', { count: 'exact', head: true })
        .eq('owner_tg_id', senderId);

      const statusEmoji = effective.isExpired ? '⏳' : '✅';
      const statusText = effective.isExpired
        ? "Muddati tugagan (Pro tarifini tanlang)"
        : `Faol (${effective.daysLeft} kun qoldi)`;

      await sendMessage(
        token,
        chatId,
        [
          "📊 <b>Hisobingiz holati</b>",
          "",
          `👤 Foydalanuvchi: <b>${escapeHtml(fullName)}</b>`,
          `💎 Tarif: <b>${escapeHtml(effective.config.name)}</b>`,
          `${statusEmoji} Holat: <b>${statusText}</b>`,
          `🤖 Botlar: <b>${botsCount || 0} / ${effective.config.maxBots}</b>`,
        ].join('\n'),
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: '🚀 Mini Appni ochish',
                  web_app: { url: getAppUrl() },
                },
              ],
            ],
          },
        }
      );
      return sendJson(res, 200, { ok: true });
    }

    // /help buyrug'i
    if (/^\/help(@\w+)?(\s|$)/i.test(text)) {
      await sendMessage(
        token,
        chatId,
        [
          "📖 <b>BotHost Uz — Qisqa yo'riqnoma</b>",
          "",
          "🤖 <b>1. Tezkor Konstruktor:</b>",
          "@BotFather dan token oling va Mini App ichida 10 soniyada botingizni ishga tushiring.",
          "",
          "📁 <b>2. Tayyor bot fayli:</b>",
          "O'zingizning <code>.py</code>, <code>.js</code> yoki <code>.zip</code> botingizni Mini App orqali yuboring.",
          "",
          "💳 <b>3. To'lov va obuna:</b>",
          "Tarif tanlang, noyob summani kartaga o'tkazing — SMS orqali avtomatik yoki chek rasmini shu yerga yuborish bilan tasdiqlanadi.",
          "",
          "⚡ <i>Buyruqlar:</i> /start • /status • /id • /help",
        ].join('\n'),
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: '🚀 Mini Appni ochish',
                  web_app: { url: getAppUrl() },
                },
              ],
            ],
          },
        }
      );
      return sendJson(res, 200, { ok: true });
    }

    // 2. Kontakt yuborildi (ro'yxatdan o'tish)
    if (message.contact) {
      const contact = message.contact;
      if (Number(contact.user_id) !== senderId) {
        await sendMessage(
          token,
          chatId,
          "⚠️ Iltimos, faqat <b>o'zingizga tegishli</b> telefon raqamingizni pastdagi tugma orqali yuboring."
        );
        return sendJson(res, 200, { ok: true });
      }

      const cleanPhone = String(contact.phone_number || '').trim();
      const wasRegistered = Boolean(owner?.is_registered);
      const trialExpiresAt = wasRegistered
        ? owner.plan_expires_at
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      await supabase
        .from('owners')
        .update({
          full_name: fullName,
          username,
          phone: cleanPhone,
          is_registered: true,
          plan: wasRegistered ? owner.plan : 'free',
          plan_expires_at: trialExpiresAt,
        })
        .eq('tg_user_id', senderId);

      await sendBotSticker(token, chatId, 'success');

      const messageText = wasRegistered
        ? "✅ <b>Telefon raqamingiz muvaffaqiyatli yangilandi!</b>\n\nEndi bemalol Mini App'dan foydalanishingiz mumkin."
        : [
            "🎉 <b>Tabriklaymiz! Ro'yxatdan muvaffaqiyatli o'tdingiz!</b>",
            "",
            "🎁 Sizga <b>7 kunlik Free sinov muddati</b> sovg'a sifatida faollashtirildi!",
            "<blockquote>🤖 1 ta bot ulash • 🎛️ 5 ta tugma • 📢 Rassilka</blockquote>",
            "",
            "🚀 Endi Mini App orqali birinchi botingizni ishga tushiring!",
          ].join('\n');

      await sendMessage(token, chatId, messageText, {
        reply_markup: { remove_keyboard: true },
      });

      await sendMessage(token, chatId, "👇 <b>Boshqaruv panelini ochish uchun tugmani bosing:</b>", {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '🚀 BotHost Uz — Ochish',
                web_app: { url: getAppUrl() },
              },
            ],
          ],
        },
      });
      return sendJson(res, 200, { ok: true });
    }

    // 2.5 Admin foydalanuvchi murojaatiga reply qilib javob yozsa -> foydalanuvchiga uzatish
    const replyTo = message.reply_to_message;
    if (isAdminTgId(senderId) && replyTo && !/^\/[a-z]/i.test(text)) {
      const replySource = `${replyTo.text || ''}\n${replyTo.caption || ''}`;
      const idMatch = replySource.match(/#ID:(\d{5,15})/);
      if (idMatch) {
        const targetUserId = Number(idMatch[1]);
        const sendHeader = await sendMessage(
          token,
          targetUserId,
          '💬 <b>Administrator javobi:</b>'
        );
        const copyRes = await copyMessage(token, targetUserId, chatId, message.message_id);
        if (copyRes?.ok) {
          await sendMessage(token, chatId, `✅ Javobingiz foydalanuvchiga (<code>${targetUserId}</code>) yuborildi!`);
        } else {
          const reason = copyRes?.description || sendHeader?.description || 'Telegram xatoligi';
          await sendMessage(token, chatId, `❌ Javob yuborilmadi: ${escapeHtml(reason)}`);
        }
        return sendJson(res, 200, { ok: true });
      }
    }

    // 3. /start support — Profil -> "Admin bilan bog'lanish"
    if (/^\/start(@\w+)?\s+support(\s|$)/i.test(text)) {
      await sendMessage(
        token,
        chatId,
        [
          "📩 <b>Admin bilan bog'lanish</b>",
          "",
          "Savol, muammo yoki taklifingizni shu yerga yozib yuboring (matn, rasm, video, GIF yoki fayl bo'lishi mumkin).",
          "",
          "<i>Xabaringiz darhol administratorga yetkaziladi va javob shu bot orqali keladi.</i>",
        ].join('\n'),
        {
          reply_markup: {
            force_reply: true,
            input_field_placeholder: 'Adminga xabaringizni yozing...',
          },
        }
      );
      return sendJson(res, 200, { ok: true });
    }

    // 3.1 /start buyrug'i
    if (/^\/start(@\w+)?(\s|$)/i.test(text)) {
      const appUrl = getAppUrl();
      await sendBotSticker(token, chatId, 'welcome');

      if (!owner?.is_registered) {
        await sendMessage(
          token,
          chatId,
          [
            "🚀 <b>BotHost Uz platformasiga xush kelibsiz!</b>",
            "",
            "✨ Bu yerda siz Telegram botlaringizni bir necha soniyada ishga tushirishingiz, tugmalar yaratishingiz va obunachilarga xabar yuborishingiz mumkin.",
            "",
            "🎁 Ro'yxatdan o'tganingiz uchun <b>7 kunlik bepul sinov</b> taqdim etiladi!",
            "👇 Davom etish uchun telefon raqamingizni yuboring:",
          ].join('\n'),
          {
            reply_markup: {
              keyboard: [
                [
                  {
                    text: "📱 Kontakt bilan ro'yxatdan o'tish",
                    request_contact: true,
                  },
                ],
              ],
              resize_keyboard: true,
              one_time_keyboard: true,
            },
          }
        );
      }

      const inlineRows = [
        [
          { text: '➕ Bot ulash', callback_data: 'mb:connect' },
          { text: '🤖 Mening botlarim', callback_data: 'mb:my_bots' },
        ],
        [
          {
            text: '📱 Mini Ilovani ochish',
            web_app: { url: `${appUrl}/miniapp` },
          },
        ],
      ];

      if (isAdminTgId(senderId)) {
        inlineRows.push([
          {
            text: '🛡️ Admin panel',
            web_app: { url: `${appUrl}/admin` },
          },
        ]);
      }

      await resetUserState(supabase, chatId).catch(() => {});

      await sendMessage(
        token,
        chatId,
        [
          `👋 <b>Salom, ${escapeHtml(fullName)}!</b>`,
          "",
          "<blockquote>⚡ <b>UzHosting imkoniyatlari:</b>\n🤖 Tezkor Bot Konstruktori (24/7)\n✨ Groq AI bilan avtomatik sozlash\n📁 Tayyor bot faylini (.py/.js/.zip) joylash\n📢 Obunachilarga ommaviy rassilka\n💳 Avtomatik to'lov tizimi</blockquote>",
          "",
          "👇 Boshlash uchun quyidagi tugmalardan foydalaning:",
        ].join('\n'),
        {
          reply_markup: {
            inline_keyboard: inlineRows,
          },
        }
      );
      return sendJson(res, 200, { ok: true });
    }

    // /cancel buyrug'i — kutilayotgan holatni bekor qilish
    if (/^\/cancel(@\w+)?(\s|$)/i.test(text)) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(
        token,
        chatId,
        "✅ Joriy amal bekor qilindi.",
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '➕ Bot ulash', callback_data: 'mb:connect' },
                { text: '🤖 Mening botlarim', callback_data: 'mb:my_bots' },
              ],
            ],
          },
        }
      );
      return sendJson(res, 200, { ok: true });
    }

    // 4. To'lov cheki (photo yoki document) va adminga murojaat xabarlari
    const isReplyToSupport = Boolean(
      replyTo &&
        String(replyTo.text || '').includes("Admin bilan bog'lanish") &&
        replyTo.from?.is_bot
    );
    const isSupportCommand = /^\/support(@\w+)?(\s|$)/i.test(text);

    // Ko'p bosqichli konstruktor holatlari (matn yuborilganda, support javob bo'lmasa)
    if (text && !text.startsWith('/') && !isReplyToSupport) {
      const state = await getUserState(supabase, chatId);
      if (state.step && state.step !== 'idle') {
        const handled = await handleStatefulMessage(
          token,
          supabase,
          owner,
          senderId,
          chatId,
          text,
          state,
          getAppUrl(req)
        );
        if (handled) {
          return sendJson(res, 200, { ok: true });
        }
      }

      // Oddiy buyruq orqali Mini App qo'shish / domen ulash / o'chirish
      const lowerText = text.toLowerCase();
      const mentionsMiniApp = /(mini\s*app|mini\s*ilova|miniapp|web\s*app)/i.test(lowerText);
      const isRemoveIntent = /(o['’`]chir|olib\s*tashla|kerak\s*emas|bekor|tozala|remove|delete|off)/i.test(lowerText);
      const isAddOrSetIntent = /(qo['’`]sh|ula|qo['’`]y|o['’`]zgartir|almashtir|qil|set|add|yangila)/i.test(lowerText);

      if (mentionsMiniApp && (isRemoveIntent || isAddOrSetIntent)) {
        const { data: userBots } = await supabase
          .from('bots')
          .select('id, bot_username, encrypted_token')
          .eq('owner_tg_id', senderId)
          .order('created_at', { ascending: false });

        if (!userBots || userBots.length === 0) {
          await sendMessage(
            token,
            chatId,
            "⚠️ Sizda hali ulangan bot yo'q. Avval <b>➕ Bot ulash</b> tugmasi orqali bot ulang.",
            {
              reply_markup: {
                inline_keyboard: [[{ text: '➕ Bot ulash', callback_data: 'mb:connect' }]],
              },
            }
          );
          return sendJson(res, 200, { ok: true });
        }

        const cmdUrl = extractUrlFromText(text);
        if (userBots.length === 1) {
          const targetBot = userBots[0];
          if (isRemoveIntent && !cmdUrl) {
            const resRemove = await saveBotMiniAppUrl(
              supabase,
              targetBot.id,
              senderId,
              targetBot.encrypted_token,
              ''
            );
            if (!resRemove.ok) {
              await sendMessage(
                token,
                chatId,
                "⚠️ Avval Supabase SQL Editor'da <code>supabase_ai_migration.sql</code> ni ishga tushiring."
              );
            } else {
              await sendMessage(
                token,
                chatId,
                `✅ <b>@${escapeHtml(targetBot.bot_username)}</b> dan Mini App olib tashlandi.`
              );
              await renderBotPanel(token, supabase, chatId, targetBot.id, senderId);
            }
            return sendJson(res, 200, { ok: true });
          }

          if (cmdUrl) {
            const resSave = await saveBotMiniAppUrl(
              supabase,
              targetBot.id,
              senderId,
              targetBot.encrypted_token,
              cmdUrl
            );
            if (!resSave.ok) {
              await sendMessage(
                token,
                chatId,
                "⚠️ Avval Supabase SQL Editor'da <code>supabase_ai_migration.sql</code> ni ishga tushiring."
              );
            } else {
              await sendMessage(
                token,
                chatId,
                `✅ <b>@${escapeHtml(targetBot.bot_username)}</b> ga Mini App ulandi!\n\n🌐 <code>${escapeHtml(cmdUrl)}</code>`,
                {
                  reply_markup: {
                    inline_keyboard: [
                      [{ text: '📱 Mini Ilovani ochish', web_app: { url: cmdUrl } }],
                    ],
                  },
                }
              );
              await renderBotPanel(token, supabase, chatId, targetBot.id, senderId);
            }
            return sendJson(res, 200, { ok: true });
          }

          await setUserState(supabase, chatId, 'awaiting_miniapp_url', targetBot.id);
          await sendMessage(
            token,
            chatId,
            [
              `🌐 <b>Mini App qo'shish — @${escapeHtml(targetBot.bot_username)}</b>`,
              '',
              'Saytingiz domeni yoki HTTPS havolasini yuboring:',
              'Masalan: <code>myshop.uz</code> yoki <code>https://myshop.uz/menu</code>',
            ].join('\n'),
            { reply_markup: { inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: 'mb:cancel' }]] } }
          );
          return sendJson(res, 200, { ok: true });
        }

        const rows = userBots.map((b) => [
          {
            text: `🤖 @${b.bot_username}`,
            callback_data: isRemoveIntent ? `mb:miniapp_off:${b.id}` : `mb:miniapp:${b.id}`,
          },
        ]);
        await sendMessage(
          token,
          chatId,
          isRemoveIntent
            ? "Qaysi botdan Mini App'ni o'chiramiz?"
            : "Qaysi botga Mini App qo'shmoqchisiz?",
          { reply_markup: { inline_keyboard: rows } }
        );
        return sendJson(res, 200, { ok: true });
      }
    }
    const hasPhoto = Boolean(message.photo && message.photo.length > 0);
    const hasDoc = Boolean(message.document && message.document.file_id);
    const hasOtherMedia = Boolean(
      message.video ||
        message.animation ||
        message.voice ||
        message.audio ||
        message.video_note ||
        message.sticker
    );

    const forwardToAdmins = async () => {
      const adminIds = getAdminTgIds();
      if (adminIds.length === 0) {
        await sendMessage(token, chatId, "⚙️ Admin sozlamalari hali yakunlanmagan.");
        return;
      }
      const header = [
        "📨 <b>Foydalanuvchidan yangi xabar!</b>",
        "",
        `👤 Ism: <b>${escapeHtml(fullName)}</b>${username ? ` (@${escapeHtml(username)})` : ''}`,
        `📱 Telefon: <code>${escapeHtml(owner?.phone || "ko'rsatilmagan")}</code>`,
        `🆔 TG ID: <code>${senderId}</code>`,
        `🔖 #ID:${senderId}`,
        "",
        "<i>Javob berish uchun ushbu xabarga Reply qiling.</i>",
      ].join('\n');

      const results = await Promise.allSettled(
        adminIds.map(async (aid) => {
          const headerRes = await sendMessage(token, aid, header);
          const copyRes = await copyMessage(token, aid, chatId, message.message_id);
          if (!headerRes?.ok && !copyRes?.ok) {
            throw new Error(headerRes?.description || copyRes?.description || `Admin ${aid} ga yuborilmadi`);
          }
          if (!copyRes?.ok) {
            console.error(`Support copyMessage failed for admin ${aid}:`, copyRes?.description);
          }
          return { aid, headerOk: Boolean(headerRes?.ok), copyOk: Boolean(copyRes?.ok) };
        })
      );

      const delivered = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r) => r.status === 'rejected');
      if (failed.length > 0) {
        console.error(
          'Support forward partial/full failure:',
          failed.map((f) => (f.reason instanceof Error ? f.reason.message : String(f.reason)))
        );
      }

      if (delivered.length === 0) {
        await sendMessage(
          token,
          chatId,
          "⚠️ <b>Xabaringizni adminga yetkazib bo'lmadi.</b>\n\nIltimos, birozdan so'ng qayta urinib ko'ring."
        );
        return;
      }

      await sendMessage(
        token,
        chatId,
        "✅ <b>Xabaringiz adminga yuborildi!</b>\n\nTez orada sizga shu bot orqali javob beramiz."
      );
    };

    if (isSupportCommand) {
      const supportText = text.replace(/^\/support(@\w+)?\s*/i, '').trim();
      if (!supportText) {
        await sendMessage(
          token,
          chatId,
          "📩 <b>Admin bilan bog'lanish</b>\n\nXabaringizni shu yerga yozib yuboring — darhol administratorga yetkazamiz.",
          {
            reply_markup: {
              force_reply: true,
              input_field_placeholder: 'Adminga xabaringizni yozing...',
            },
          }
        );
        return sendJson(res, 200, { ok: true });
      }
      await forwardToAdmins();
      return sendJson(res, 200, { ok: true });
    }

    if ((hasPhoto || hasDoc) && !isReplyToSupport) {
      const adminIds = getAdminTgIds();
      if (adminIds.length === 0) {
        await sendMessage(token, chatId, "⚙️ Admin sozlamalari hali yakunlanmagan.");
        return sendJson(res, 200, { ok: true });
      }

      const { data: pendingPayment } = await supabase
        .from('payments')
        .select('*')
        .eq('owner_tg_id', senderId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!pendingPayment) {
        // Kutilayotgan to'lov bo'lmasa — oddiy foydalanuvchi murojaati sifatida adminga uzatamiz
        await forwardToAdmins();
        return sendJson(res, 200, { ok: true });
      }

      const fileId = hasPhoto
        ? message.photo[message.photo.length - 1].file_id
        : message.document.file_id;

      await supabase
        .from('payments')
        .update({ receipt_file_id: fileId })
        .eq('id', pendingPayment.id);

      const planCfg = getPlanConfig(pendingPayment.plan);
      const caption = [
        "🧾 <b>Yangi to'lov cheki keldi!</b>",
        "",
        `👤 Foydalanuvchi: <b>${escapeHtml(fullName)}</b>${username ? ` (@${escapeHtml(username)})` : ''}`,
        `📱 Telefon: <code>${escapeHtml(owner?.phone || "ko'rsatilmagan")}</code>`,
        `🆔 TG ID: <code>${senderId}</code>`,
        `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b> (${pendingPayment.duration_days} kun)`,
        `💰 Summa: <b>${escapeHtml(formatMoney(pendingPayment.unique_amount))}</b>`,
        `🔖 To'lov ID: <code>${pendingPayment.id}</code>`,
      ].join('\n');

      const replyMarkup = {
        inline_keyboard: [
          [
            { text: '✅ Tasdiqlash', callback_data: `approve_pay:${pendingPayment.id}` },
            { text: '❌ Rad etish', callback_data: `reject_pay:${pendingPayment.id}` },
          ],
        ],
      };

      await Promise.allSettled(
        adminIds.map((aid) =>
          hasPhoto
            ? sendPhoto(token, aid, fileId, caption, { reply_markup: replyMarkup })
            : callTelegram(token, 'sendDocument', {
                chat_id: aid,
                document: fileId,
                caption,
                parse_mode: 'HTML',
                reply_markup: replyMarkup,
              })
        )
      );

      await sendBotSticker(token, chatId, 'payment');
      await sendMessage(
        token,
        chatId,
        "⏳ <b>Chekingiz adminga yuborildi!</b>\n\nTekshiruv yakunlanishi bilan sizga darhol xabar beramiz. Odatda bu bir necha daqiqa oladi. ✨"
      );
      return sendJson(res, 200, { ok: true });
    }

    // Oddiy matn, rasm/fayl (support reply), video, GIF, ovozli xabar -> adminga uzatish
    const isPlainUserMessage =
      isReplyToSupport ||
      hasOtherMedia ||
      (Boolean(text) && !text.startsWith('/'));

    if (isReplyToSupport || (isPlainUserMessage && !isAdminTgId(senderId))) {
      await forwardToAdmins();
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('Master webhook error:', err);
    return sendJson(res, 200, { ok: true });
  }
}

async function handleCallbackQuery(token, supabase, query) {
  const fromId = Number(query.from?.id);
  const data = String(query.data || '');
  const chatId = query.message?.chat?.id;
  const messageId = query.message?.message_id;

  // Foydalanuvchi konstruktor tugmalari (mb:*)
  if (data.startsWith('mb:')) {
    await handleBuilderCallback(token, supabase, query, fromId, chatId, messageId, data);
    return;
  }

  if (!isAdminTgId(fromId)) {
    await answerCallbackQuery(token, query.id, "🔒 Sizda ruxsat yo'q", true);
    return;
  }

  const isApprove = data.startsWith('approve_pay:');
  const isReject = data.startsWith('reject_pay:');
  if (!isApprove && !isReject) {
    await answerCallbackQuery(token, query.id, "Noma'lum buyruq");
    return;
  }

  const paymentId = data.split(':')[1];
  const { data: payment } = await supabase
    .from('payments')
    .select('*')
    .eq('id', paymentId)
    .maybeSingle();

  if (!payment) {
    await answerCallbackQuery(token, query.id, "❌ To'lov topilmadi", true);
    return;
  }

  if (payment.status !== 'pending') {
    await answerCallbackQuery(token, query.id, `ℹ️ Bu to'lov allaqachon: ${payment.status}`, true);
    return;
  }

  if (isApprove) {
    const { data: updatedPayment, error: payErr } = await supabase
      .from('payments')
      .update({
        status: 'paid',
        confirmed_by: 'admin_bot',
        paid_at: new Date().toISOString(),
      })
      .eq('id', payment.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (payErr || !updatedPayment) {
      await answerCallbackQuery(token, query.id, "❌ Xatolik yoki allaqachon tasdiqlangan", true);
      return;
    }

    const { data: owner } = await supabase
      .from('owners')
      .select('plan_expires_at, plan')
      .eq('tg_user_id', payment.owner_tg_id)
      .maybeSingle();

    const newExpiry = calculateExtendedExpiry(owner?.plan_expires_at, payment.duration_days);

    await supabase
      .from('owners')
      .update({
        plan: payment.plan,
        plan_expires_at: newExpiry,
      })
      .eq('tg_user_id', payment.owner_tg_id);

    const planCfg = getPlanConfig(payment.plan);
    const expiryDateStr = new Date(newExpiry).toLocaleDateString('uz-UZ');

    await sendBotSticker(token, payment.owner_tg_id, 'success');
    await sendMessage(
      token,
      payment.owner_tg_id,
      [
        "🎉 <b>To'lovingiz muvaffaqiyatli tasdiqlandi!</b>",
        "",
        `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b>`,
        `💰 Summa: <b>${escapeHtml(formatMoney(payment.unique_amount))}</b>`,
        `📅 Amal qilish muddati: <b>${escapeHtml(expiryDateStr)}</b>`,
        "",
        "🚀 Endi barcha imkoniyatlardan to'liq foydalanishingiz mumkin!",
      ].join('\n'),
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '🚀 Mini Appni ochish', web_app: { url: getAppUrl() } }],
          ],
        },
      }
    );

    if (chatId && messageId) {
      const updatedCaption = `${query.message.caption || query.message.text || ''}\n\n✅ <b>Holat:</b> Tasdiqlandi`;
      if (query.message.caption !== undefined) {
        await editMessageCaption(token, chatId, messageId, updatedCaption);
      } else {
        await editMessageText(token, chatId, messageId, updatedCaption);
      }
    }

    await answerCallbackQuery(token, query.id, "✅ To'lov tasdiqlandi!");
  } else {
    const { data: rejectedPayment } = await supabase
      .from('payments')
      .update({ status: 'rejected', confirmed_by: 'admin_bot' })
      .eq('id', payment.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (!rejectedPayment) {
      await answerCallbackQuery(token, query.id, "ℹ️ To'lov allaqachon qayta ishlangan", true);
      return;
    }

    await sendBotSticker(token, payment.owner_tg_id, 'warning');
    await sendMessage(
      token,
      payment.owner_tg_id,
      "❌ <b>Afsuski, to'lov chekingiz tasdiqlanmadi.</b>\n\nIltimos, o'tkazilgan summani tekshirib qayta yuboring yoki platforma administratoriga murojaat qiling."
    );

    if (chatId && messageId) {
      const updatedCaption = `${query.message.caption || query.message.text || ''}\n\n❌ <b>Holat:</b> Rad etildi`;
      if (query.message.caption !== undefined) {
        await editMessageCaption(token, chatId, messageId, updatedCaption);
      } else {
        await editMessageText(token, chatId, messageId, updatedCaption);
      }
    }

    await answerCallbackQuery(token, query.id, "❌ To'lov rad etildi");
  }
}

async function renderBotPanel(token, supabase, chatId, botId, ownerTgId, messageId = null) {
  const { data: bot } = await supabase
    .from('bots')
    .select('id, owner_tg_id, bot_username, bot_name, start_text, is_active, created_at')
    .eq('id', botId)
    .eq('owner_tg_id', ownerTgId)
    .maybeSingle();

  if (!bot) {
    await sendMessage(token, chatId, "⚠️ Bot topilmadi yoki sizga tegishli emas.");
    return;
  }

  // AI va Mini App ustunlarini xavfsiz o'qish (migratsiya hali ishlatilmagan bo'lsa ham yiqilmasin)
  let aiEnabled = false;
  let aiPrompt = '';
  let customMiniAppUrl = '';
  const { data: aiRow, error: aiErr } = await supabase
    .from('bots')
    .select('ai_enabled, ai_prompt, miniapp_config')
    .eq('id', bot.id)
    .maybeSingle();
  if (!aiErr && aiRow) {
    aiEnabled = Boolean(aiRow.ai_enabled);
    aiPrompt = String(aiRow.ai_prompt || '');
    customMiniAppUrl = getCustomMiniAppUrl(aiRow);
  } else {
    const { data: aiOnlyRow, error: aiOnlyErr } = await supabase
      .from('bots')
      .select('ai_enabled, ai_prompt')
      .eq('id', bot.id)
      .maybeSingle();
    if (!aiOnlyErr && aiOnlyRow) {
      aiEnabled = Boolean(aiOnlyRow.ai_enabled);
      aiPrompt = String(aiOnlyRow.ai_prompt || '');
    }
  }

  const [{ count: usersCount }, { count: buttonsCount }] = await Promise.all([
    supabase.from('bot_users').select('id', { count: 'exact', head: true }).eq('bot_id', bot.id),
    supabase.from('buttons').select('id', { count: 'exact', head: true }).eq('bot_id', bot.id),
  ]);

  const statusText = bot.is_active ? '🟢 Faol (24/7)' : "⏸ To'xtatilgan";
  const aiStatus = aiEnabled ? 'YOQIQ' : "O'CHIQ";
  const promptPreview = aiPrompt
    ? `\n🧠 <i>AI yo'riqnoma:</i> ${escapeHtml(aiPrompt.slice(0, 80))}${aiPrompt.length > 80 ? '…' : ''}`
    : '';
  const miniAppLine = customMiniAppUrl
    ? `🌐 Mini App: <code>${escapeHtml(customMiniAppUrl)}</code>`
    : `🌐 Mini App: <i>Qo'shilmagan</i>`;

  const text = [
    `🤖 <b>@${escapeHtml(bot.bot_username)}</b>`,
    "",
    `📡 Holat: <b>${statusText}</b>`,
    `👥 Obunachilar: <b>${usersCount || 0}</b>`,
    `🔘 Tugmalar: <b>${buttonsCount || 0}</b>`,
    `🤖 AI yordamchi: <b>${aiStatus}</b>${promptPreview}`,
    miniAppLine,
    "",
    "👇 Boshqarish uchun amalni tanlang:",
  ].join('\n');

  const miniAppRows = customMiniAppUrl
    ? [
        [{ text: '📱 Mini Ilovani ochish', web_app: { url: customMiniAppUrl } }],
        [
          { text: "🌐 Domen o'zgartirish", callback_data: `mb:miniapp:${bot.id}` },
          { text: "❌ Mini App o'chirish", callback_data: `mb:miniapp_off:${bot.id}` },
        ],
      ]
    : [[{ text: "🌐 Mini App qo'shish", callback_data: `mb:miniapp:${bot.id}` }]];

  const replyMarkup = {
    inline_keyboard: [
      ...miniAppRows,
      [{ text: "✏️ /start matnini o'zgartirish", callback_data: `mb:start:${bot.id}` }],
      [{ text: "🔘 Tugma qo'shish", callback_data: `mb:addbtn:${bot.id}` }],
      [{ text: `🤖 AI yordamchi: ${aiStatus}`, callback_data: `mb:aitoggle:${bot.id}` }],
      [{ text: "✨ AI bilan qayta sozlash", callback_data: `mb:aisetup:${bot.id}` }],
      [{ text: "🧠 AI yo'riqnomasi (prompt)", callback_data: `mb:aiprompt:${bot.id}` }],
      [{ text: '🐍 aiogram kodi (.py)', callback_data: `mb:aiogram:${bot.id}` }],
      [
        {
          text: bot.is_active ? "⏸ To'xtatish" : '▶️ Yoqish',
          callback_data: `mb:toggle:${bot.id}`,
        },
        { text: "🗑 Botni o'chirish", callback_data: `mb:delconfirm:${bot.id}` },
      ],
      [{ text: '⬅️ Mening botlarim', callback_data: 'mb:my_bots' }],
    ],
  };

  if (messageId) {
    const edited = await editMessageText(token, chatId, messageId, text, { reply_markup: replyMarkup });
    if (edited?.ok) return;
  }
  await sendMessage(token, chatId, text, { reply_markup: replyMarkup });
}

async function saveBotMiniAppUrl(supabase, botId, ownerTgId, encryptedToken, rawUrl) {
  const cleanUrl = rawUrl ? normalizeMiniAppUrl(rawUrl) : '';
  if (rawUrl && !cleanUrl) {
    return { ok: false, invalid: true };
  }

  const { data: existingMini } = await supabase
    .from('bots')
    .select('miniapp_config')
    .eq('id', botId)
    .eq('owner_tg_id', ownerTgId)
    .maybeSingle();

  const prev =
    existingMini?.miniapp_config && typeof existingMini.miniapp_config === 'object'
      ? existingMini.miniapp_config
      : {};
  const { url: _old, ...rest } = prev;
  const nextConfig = cleanUrl ? { ...rest, url: cleanUrl } : Object.keys(rest).length > 0 ? rest : null;

  const { error } = await supabase
    .from('bots')
    .update({ miniapp_config: nextConfig })
    .eq('id', botId)
    .eq('owner_tg_id', ownerTgId);

  if (error) {
    return { ok: false, error };
  }

  if (encryptedToken) {
    try {
      const botToken = decryptToken(encryptedToken);
      await syncBotMenuButton(botToken, cleanUrl);
    } catch {
      // non-blocking menu button sync
    }
  }

  return { ok: true, url: cleanUrl };
}

async function handleBuilderCallback(token, supabase, query, fromId, chatId, messageId, data) {
  const cancelMarkup = {
    inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: 'mb:cancel' }]],
  };

  if (data === 'mb:cancel') {
    await resetUserState(supabase, chatId).catch(() => {});
    await answerCallbackQuery(token, query.id, 'Bekor qilindi');
    await sendMessage(token, chatId, '✅ Amal bekor qilindi.', {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '➕ Bot ulash', callback_data: 'mb:connect' },
            { text: '🤖 Mening botlarim', callback_data: 'mb:my_bots' },
          ],
        ],
      },
    });
    return;
  }

  if (data === 'mb:connect') {
    const ok = await setUserState(supabase, chatId, 'awaiting_token', null);
    await answerCallbackQuery(token, query.id);
    if (!ok) {
      await sendMessage(
        token,
        chatId,
        "⚠️ Baza migratsiyasi (<code>supabase_ai_migration.sql</code>) hali bajarilmagan. Hozircha Mini App orqali bot ulashingiz mumkin.",
        {
          reply_markup: {
            inline_keyboard: [[{ text: '🚀 UzHosting — Ochish', web_app: { url: getAppUrl() } }]],
          },
        }
      );
      return;
    }
    await sendMessage(
      token,
      chatId,
      [
        "➕ <b>Yangi bot ulash</b>",
        "",
        "@BotFather dan olingan bot tokenini shu yerga yuboring.",
        "Masalan: <code>1234567890:AAH...</code>",
        "",
        "🔒 Token AES-256-GCM bilan shifrlanib saqlanadi.",
      ].join('\n'),
      { reply_markup: cancelMarkup }
    );
    return;
  }

  if (data === 'mb:my_bots') {
    await resetUserState(supabase, chatId).catch(() => {});
    await answerCallbackQuery(token, query.id);
    const { data: bots } = await supabase
      .from('bots')
      .select('id, bot_username, is_active')
      .eq('owner_tg_id', fromId)
      .order('created_at', { ascending: false });

    if (!bots || bots.length === 0) {
      await sendMessage(
        token,
        chatId,
        "🤖 Sizda hozircha ulangan botlar yo'q.\n\nBirinchi botingizni 10 soniyada ulash uchun pastdagi tugmani bosing:",
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: '➕ Bot ulash', callback_data: 'mb:connect' }],
              [{ text: '🚀 UzHosting — Ochish', web_app: { url: getAppUrl() } }],
            ],
          },
        }
      );
      return;
    }

    const rows = bots.map((b) => [
      {
        text: `${b.is_active ? '🟢' : '⏸'} @${b.bot_username}`,
        callback_data: `mb:bot:${b.id}`,
      },
    ]);
    rows.push([{ text: '➕ Yangi bot ulash', callback_data: 'mb:connect' }]);

    const text = "🤖 <b>Mening botlarim</b>\n\nBoshqarish uchun botni tanlang:";
    if (messageId) {
      const edited = await editMessageText(token, chatId, messageId, text, {
        reply_markup: { inline_keyboard: rows },
      });
      if (edited?.ok) return;
    }
    await sendMessage(token, chatId, text, { reply_markup: { inline_keyboard: rows } });
    return;
  }

  const parts = data.split(':');
  const action = parts[1];
  const botId = parts[2];
  if (!botId) {
    await answerCallbackQuery(token, query.id, "Noma'lum buyruq");
    return;
  }

  const { data: bot } = await supabase
    .from('bots')
    .select('id, owner_tg_id, bot_username, is_active, encrypted_token')
    .eq('id', botId)
    .eq('owner_tg_id', fromId)
    .maybeSingle();

  if (!bot) {
    await answerCallbackQuery(token, query.id, '⚠️ Bot topilmadi', true);
    return;
  }

  if (action === 'bot' || action === 'skip_ai') {
    if (action === 'skip_ai') {
      await resetUserState(supabase, chatId).catch(() => {});
      await answerCallbackQuery(token, query.id, "Keyinroq sozlashingiz mumkin");
    } else {
      await answerCallbackQuery(token, query.id);
    }
    await renderBotPanel(token, supabase, chatId, bot.id, fromId, messageId);
    return;
  }

  if (action === 'miniapp') {
    await setUserState(supabase, chatId, 'awaiting_miniapp_url', bot.id);
    await answerCallbackQuery(token, query.id);
    await sendMessage(
      token,
      chatId,
      [
        `🌐 <b>Mini App qo'shish — @${escapeHtml(bot.bot_username)}</b>`,
        '',
        'O‘zingizning sayt domeni yoki HTTPS havolasini yuboring:',
        'Masalan: <code>myshop.uz</code> yoki <code>https://myshop.uz/menu</code>',
        '',
        'Telegram botdagi <b>Mini Ilovani ochish</b> tugmasi va menyu tugmasi aynan shu saytni ochadi.',
      ].join('\n'),
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "❌ Mini App'ni o'chirish", callback_data: `mb:miniapp_off:${bot.id}` }],
            [{ text: '◀️ Bekor qilish', callback_data: 'mb:cancel' }],
          ],
        },
      }
    );
    return;
  }

  if (action === 'miniapp_off') {
    await resetUserState(supabase, chatId).catch(() => {});
    const resRemove = await saveBotMiniAppUrl(supabase, bot.id, fromId, bot.encrypted_token, '');
    if (!resRemove.ok) {
      await answerCallbackQuery(
        token,
        query.id,
        '⚠️ Avval supabase_ai_migration.sql ni ishga tushiring',
        true
      );
      return;
    }
    await answerCallbackQuery(token, query.id, "✅ Mini App o'chirildi");
    await renderBotPanel(token, supabase, chatId, bot.id, fromId, messageId);
    return;
  }

  if (action === 'aiogram') {
    await answerCallbackQuery(token, query.id, '🐍 aiogram kodi tayyorlanmoqda...');
    const { data: fullBot } = await supabase
      .from('bots')
      .select('id, bot_username, bot_name, start_text')
      .eq('id', bot.id)
      .eq('owner_tg_id', fromId)
      .maybeSingle();

    let aiEnabled = false;
    let aiPrompt = '';
    let customMiniAppUrl = '';
    const { data: aiRow, error: aiErr } = await supabase
      .from('bots')
      .select('ai_enabled, ai_prompt, miniapp_config')
      .eq('id', bot.id)
      .maybeSingle();
    if (!aiErr && aiRow) {
      aiEnabled = Boolean(aiRow.ai_enabled);
      aiPrompt = String(aiRow.ai_prompt || '');
      customMiniAppUrl = getCustomMiniAppUrl(aiRow);
    }

    const { data: btns } = await supabase
      .from('buttons')
      .select('id, label, reply_text, sort_order')
      .eq('bot_id', bot.id)
      .order('sort_order', { ascending: true });

    const pyCode = generateAiogramBotPy({
      botUsername: fullBot?.bot_username || bot.bot_username,
      botName: fullBot?.bot_name || bot.bot_username,
      startText: fullBot?.start_text || 'Assalomu alaykum!',
      buttons: btns || [],
      aiEnabled,
      aiPrompt,
      miniAppUrl: customMiniAppUrl,
    });
    const safeName = String(bot.bot_username || 'bot').replace(/[^a-zA-Z0-9_-]/g, '_');
    await sendDocumentBuffer(
      token,
      chatId,
      Buffer.from(pyCode, 'utf8'),
      `${safeName}_aiogram_bot.py`,
      'text/x-python',
      `🐍 <b>@${escapeHtml(bot.bot_username)} — aiogram 3.x kodi</b>\n\nO'rnatish: <code>pip install aiogram aiohttp</code>\nToken va GROQ_API_KEY env'ga yozib <code>python ${safeName}_aiogram_bot.py</code> qilib ishga tushiring.`
    );
    return;
  }

  if (action === 'start') {
    await setUserState(supabase, chatId, 'awaiting_start_text', bot.id);
    await answerCallbackQuery(token, query.id);
    await sendMessage(
      token,
      chatId,
      `✏️ <b>@${escapeHtml(bot.bot_username)}</b> uchun yangi <code>/start</code> xabar matnini yuboring:`,
      { reply_markup: cancelMarkup }
    );
    return;
  }

  if (action === 'addbtn') {
    await setUserState(supabase, chatId, 'awaiting_button', bot.id);
    await answerCallbackQuery(token, query.id);
    await sendMessage(
      token,
      chatId,
      [
        `🔘 <b>@${escapeHtml(bot.bot_username)}</b> ga yangi tugma qo'shish`,
        "",
        "Xabarni quyidagi formatda yuboring:",
        "<code>Tugma nomi | Javob matni</code>",
        "",
        "Masalan:",
        "<code>💰 Narxlar | Bizda narxlar 20 000 so'mdan boshlanadi.</code>",
      ].join('\n'),
      { reply_markup: cancelMarkup }
    );
    return;
  }

  if (action === 'aitoggle') {
    const { data: aiRow, error: readErr } = await supabase
      .from('bots')
      .select('ai_enabled')
      .eq('id', bot.id)
      .maybeSingle();

    if (readErr) {
      await answerCallbackQuery(
        token,
        query.id,
        '⚠️ Avval Supabase SQL migration (supabase_ai_migration.sql) ni ishga tushiring',
        true
      );
      return;
    }

    const nextEnabled = !Boolean(aiRow?.ai_enabled);
    await supabase.from('bots').update({ ai_enabled: nextEnabled }).eq('id', bot.id);
    await answerCallbackQuery(
      token,
      query.id,
      nextEnabled ? '🤖 AI yordamchi yoqildi!' : "🤖 AI yordamchi o'chirildi"
    );
    await renderBotPanel(token, supabase, chatId, bot.id, fromId, messageId);
    return;
  }

  if (action === 'aisetup') {
    if (!isGroqConfigured()) {
      await answerCallbackQuery(token, query.id, '⚠️ GROQ_API_KEY hali Vercelda sozlanmagan', true);
      return;
    }
    await setUserState(supabase, chatId, 'awaiting_ai_setup', bot.id);
    await answerCallbackQuery(token, query.id);
    await sendMessage(
      token,
      chatId,
      [
        `✨ <b>AI bilan avtomatik sozlash — @${escapeHtml(bot.bot_username)}</b>`,
        "",
        "Biznesingiz yoki loyihangiz haqida <b>1 ta qisqa gap</b> yozing.",
        "Groq AI sizga <code>/start</code> matni, tugmalar va AI yo'riqnomani avtomatik yaratadi!",
        "",
        "Masalan: <i>\"Toshkentda gullar yetkazib berish do'koni, 24/7 ishlaymiz, narxlar 100 ming so'mdan.\"</i>",
      ].join('\n'),
      { reply_markup: cancelMarkup }
    );
    return;
  }

  if (action === 'aiprompt') {
    await setUserState(supabase, chatId, 'awaiting_ai_prompt', bot.id);
    await answerCallbackQuery(token, query.id);
    await sendMessage(
      token,
      chatId,
      [
        `🧠 <b>AI yo'riqnomasi — @${escapeHtml(bot.bot_username)}</b>`,
        "",
        "AI yordamchi foydalanuvchilarga qanday javob berishini yozing (kompaniya haqida, narxlar, manzil, ish vaqti va h.k.):",
      ].join('\n'),
      { reply_markup: cancelMarkup }
    );
    return;
  }

  if (action === 'toggle') {
    const nextActive = !Boolean(bot.is_active);
    await supabase.from('bots').update({ is_active: nextActive }).eq('id', bot.id);
    await answerCallbackQuery(token, query.id, nextActive ? '▶️ Bot yoqildi' : "⏸ Bot to'xtatildi");
    await renderBotPanel(token, supabase, chatId, bot.id, fromId, messageId);
    return;
  }

  if (action === 'delconfirm') {
    await answerCallbackQuery(token, query.id);
    await editMessageText(
      token,
      chatId,
      messageId,
      `🗑 <b>@${escapeHtml(bot.bot_username)}</b> botini rostdan ham o'chirmoqchimisiz?\n\nWebhook uziladi va barcha tugmalar o'chiriladi.`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ Ha, o'chirish", callback_data: `mb:del:${bot.id}` },
              { text: '❌ Bekor qilish', callback_data: `mb:bot:${bot.id}` },
            ],
          ],
        },
      }
    );
    return;
  }

  if (action === 'del') {
    try {
      await deleteWebhook(decryptToken(bot.encrypted_token));
    } catch {
      // ignore webhook error on delete
    }
    await supabase.from('bots').delete().eq('id', bot.id).eq('owner_tg_id', fromId);
    await answerCallbackQuery(token, query.id, "🗑 Bot o'chirildi");
    await editMessageText(
      token,
      chatId,
      messageId,
      `🗑 <b>@${escapeHtml(bot.bot_username)}</b> muvaffaqiyatli o'chirildi.`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: '🤖 Mening botlarim', callback_data: 'mb:my_bots' },
              { text: '➕ Yangi bot ulash', callback_data: 'mb:connect' },
            ],
          ],
        },
      }
    );
  }
}

async function handleStatefulMessage(token, supabase, owner, senderId, chatId, text, state, appUrl = getAppUrl()) {
  const step = state.step;
  const botId = state.selected_bot_id;

  if (step === 'awaiting_token') {
    const rawToken = text.trim();
    if (!BOT_TOKEN_REGEX.test(rawToken)) {
      await sendMessage(
        token,
        chatId,
        "⚠️ Token formati noto'g'ri. @BotFather bergan tokenni kiriting (masalan: <code>1234567890:AAH...</code>).",
        { reply_markup: { inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: 'mb:cancel' }]] } }
      );
      return true;
    }

    if (!owner?.is_registered) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(token, chatId, "⚠️ Avval telefon raqamingiz bilan ro'yxatdan o'ting (/start).");
      return true;
    }

    const effective = getEffectivePlan(owner);
    if (effective.isExpired) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(
        token,
        chatId,
        "⏳ Sinov muddati tugagan. Bot ulash uchun Mini App'dan tarif tanlang.",
        { reply_markup: { inline_keyboard: [[{ text: '💎 Tariflar', web_app: { url: appUrl } }]] } }
      );
      return true;
    }

    if (rawToken === token) {
      await sendMessage(token, chatId, "⚠️ Asosiy platforma botini ulab bo'lmaydi. Boshqa bot tokenini yuboring.");
      return true;
    }

    const { count: currentCount } = await supabase
      .from('bots')
      .select('id', { count: 'exact', head: true })
      .eq('owner_tg_id', senderId);

    if ((currentCount || 0) >= effective.config.maxBots) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(
        token,
        chatId,
        `⚠️ Joriy tarifingiz limiti: <b>${effective.config.maxBots} ta bot</b>. Ko'proq bot ulash uchun tarifni yangilang.`,
        { reply_markup: { inline_keyboard: [[{ text: '💎 Tariflar', web_app: { url: appUrl } }]] } }
      );
      return true;
    }

    const meRes = await getMe(rawToken);
    if (!meRes?.ok || !meRes.result?.username) {
      await sendMessage(token, chatId, "❌ Token yaroqsiz yoki Telegram bilan bog'lanib bo'lmadi. Tekshirib qayta yuboring.");
      return true;
    }

    const botUsername = meRes.result.username;
    const botName = meRes.result.first_name || botUsername;

    const { data: existingBot } = await supabase
      .from('bots')
      .select('id')
      .ilike('bot_username', botUsername)
      .maybeSingle();

    if (existingBot) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(token, chatId, `⚠️ <b>@${escapeHtml(botUsername)}</b> allaqachon platformaga ulangan.`);
      return true;
    }

    let encryptedToken;
    try {
      encryptedToken = encryptToken(rawToken);
    } catch {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(token, chatId, "❌ Server shifrlash kalitida xatolik yuz berdi.");
      return true;
    }

    const webhookSecret = generateWebhookSecret();
    const { data: inserted, error: insErr } = await supabase
      .from('bots')
      .insert({
        owner_tg_id: senderId,
        bot_username: botUsername,
        bot_name: botName,
        encrypted_token: encryptedToken,
        webhook_secret: webhookSecret,
        start_text: 'Assalomu alaykum! Botimizga xush kelibsiz.',
        is_active: true,
      })
      .select('id, bot_username')
      .single();

    if (insErr || !inserted) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(token, chatId, '❌ Botni bazaga saqlashda xatolik yuz berdi.');
      return true;
    }

    const webhookUrl = `${appUrl}/api/bot/${inserted.id}`;
    const hookRes = await setWebhook(rawToken, webhookUrl, webhookSecret);
    if (!hookRes?.ok) {
      await supabase.from('bots').delete().eq('id', inserted.id);
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(token, chatId, `❌ Webhook ulanmadi: ${escapeHtml(hookRes?.description || 'xatolik')}`);
      return true;
    }

    // Mini App endi avtomatik ulanmaydi — faqat bot egasi o'zi domen/URL bersa ulanadi.
    await sendBotSticker(token, chatId, 'success');
    if (isGroqConfigured()) {
      const stateSaved = await setUserState(supabase, chatId, 'awaiting_ai_setup', inserted.id);
      if (stateSaved) {
        await sendMessage(
          token,
          chatId,
          [
            `✅ <b>@${escapeHtml(inserted.bot_username)} muvaffaqiyatli ulandi!</b>`,
            '',
            "Endi botingiz qanday bo'lishini, qanday tugmalar chiqishini va mijozlarga qanday javob berishini oddiy so'z bilan yozing.",
            '',
            '<i>Masalan: "Bu o\'quv markazi boti. Ingliz tili kursi 300 000 so\'m, manzil Toshkent. Kurslar, Narxlar, Manzil tugmalari bo\'lsin."</i>',
          ].join('\n'),
          {
            reply_markup: {
              inline_keyboard: [
                [{ text: '⏭ Keyinroq sozlash', callback_data: `mb:skip_ai:${inserted.id}` }],
              ],
            },
          }
        );
        return true;
      }
    }

    await resetUserState(supabase, chatId).catch(() => {});
    await sendMessage(
      token,
      chatId,
      `🎉 <b>@${escapeHtml(inserted.bot_username)} 24/7 rejimda ishga tushdi!</b>\n\nEndi uni pastdagi tugma orqali sozlashingiz yoki ✨ AI bilan tayyorlashingiz mumkin:`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: `⚙️ @${inserted.bot_username} ni boshqarish`, callback_data: `mb:bot:${inserted.id}` }]],
        },
      }
    );
    return true;
  }

  if (!botId) {
    await resetUserState(supabase, chatId).catch(() => {});
    return false;
  }

  if (step === 'awaiting_start_text') {
    const newStart = text.trim().slice(0, 2000);
    await supabase.from('bots').update({ start_text: newStart }).eq('id', botId).eq('owner_tg_id', senderId);
    await resetUserState(supabase, chatId).catch(() => {});
    await sendMessage(token, chatId, '✅ <b>/start matni muvaffaqiyatli yangilandi!</b>');
    await renderBotPanel(token, supabase, chatId, botId, senderId);
    return true;
  }

  if (step === 'awaiting_button') {
    const sepIdx = text.indexOf('|');
    if (sepIdx === -1) {
      await sendMessage(
        token,
        chatId,
        "⚠️ Format noto'g'ri! Iltimos, <code>|</code> belgisi bilan ajrating:\n<code>Tugma nomi | Javob matni</code>",
        { reply_markup: { inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: 'mb:cancel' }]] } }
      );
      return true;
    }
    const label = text.slice(0, sepIdx).trim().slice(0, 64);
    const replyText = text.slice(sepIdx + 1).trim().slice(0, 3000);
    if (!label || !replyText) {
      await sendMessage(token, chatId, "⚠️ Tugma nomi ham, javob matni ham bo'sh bo'lmasligi kerak.");
      return true;
    }

    const effective = getEffectivePlan(owner);
    const { count } = await supabase.from('buttons').select('id', { count: 'exact', head: true }).eq('bot_id', botId);
    if ((count || 0) >= effective.config.maxButtons) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(token, chatId, `⚠️ Joriy tarifingizda tugmalar limiti: ${effective.config.maxButtons} ta.`);
      return true;
    }

    const { error: btnErr } = await supabase.from('buttons').insert({
      bot_id: botId,
      label,
      reply_text: replyText,
      sort_order: count || 0,
    });
    await resetUserState(supabase, chatId).catch(() => {});
    if (btnErr) {
      console.error('Master builder button insert error:', btnErr.message);
      await sendMessage(token, chatId, "❌ Tugmani saqlashda xatolik yuz berdi.");
      return true;
    }
    await sendMessage(token, chatId, `✅ Tugma qo'shildi: <b>${escapeHtml(label)}</b>`);
    await renderBotPanel(token, supabase, chatId, botId, senderId);
    return true;
  }

  if (step === 'awaiting_ai_prompt') {
    const prompt = text.trim().slice(0, 2500);
    const { error } = await supabase
      .from('bots')
      .update({ ai_prompt: prompt, ai_enabled: true })
      .eq('id', botId)
      .eq('owner_tg_id', senderId);

    await resetUserState(supabase, chatId).catch(() => {});
    if (error) {
      await sendMessage(token, chatId, '⚠️ Avval Supabase SQL migration (<code>supabase_ai_migration.sql</code>) ni ishga tushiring.');
      return true;
    }
    await sendMessage(token, chatId, "✅ <b>AI yo'riqnoma saqlandi va AI yordamchi yoqildi!</b>");
    await renderBotPanel(token, supabase, chatId, botId, senderId);
    return true;
  }

  if (step === 'awaiting_miniapp_url') {
    const cleanUrl = normalizeMiniAppUrl(text);
    if (!cleanUrl) {
      await sendMessage(
        token,
        chatId,
        "⚠️ To'g'ri domen yoki HTTPS havola yuboring.\n\nMasalan: <code>myshop.uz</code> yoki <code>https://myshop.uz/menu</code>",
        { reply_markup: { inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: 'mb:cancel' }]] } }
      );
      return true;
    }

    const { data: targetBot } = await supabase
      .from('bots')
      .select('id, bot_username, encrypted_token')
      .eq('id', botId)
      .eq('owner_tg_id', senderId)
      .maybeSingle();

    if (!targetBot) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(token, chatId, '⚠️ Bot topilmadi.');
      return true;
    }

    const saved = await saveBotMiniAppUrl(
      supabase,
      targetBot.id,
      senderId,
      targetBot.encrypted_token,
      cleanUrl
    );
    await resetUserState(supabase, chatId).catch(() => {});

    if (!saved.ok) {
      await sendMessage(
        token,
        chatId,
        "⚠️ Avval Supabase SQL Editor'da <code>supabase_ai_migration.sql</code> ni ishga tushiring."
      );
      return true;
    }

    await sendMessage(
      token,
      chatId,
      [
        `✅ <b>@${escapeHtml(targetBot.bot_username)}</b> ga Mini App muvaffaqiyatli ulandi!`,
        '',
        `🌐 Manzil: <code>${escapeHtml(cleanUrl)}</code>`,
        '',
        "Endi botda <b>/start</b> bosilganda va menyu tugmasida aynan shu saytingiz ochiladi.",
      ].join('\n'),
      {
        reply_markup: {
          inline_keyboard: [[{ text: '📱 Mini Ilovani ochish', web_app: { url: cleanUrl } }]],
        },
      }
    );
    await renderBotPanel(token, supabase, chatId, targetBot.id, senderId);
    return true;
  }

  if (step === 'awaiting_ai_setup') {
    await sendMessage(token, chatId, '⏳ AI botingizni sozlamoqda...');
    try {
      const cfg = await generateBotConfig(text);

      // Faqat egasi buyruq bilan domen/URL yuborgan bo'lsa Mini App ulaymiz!
      const { data: currentBot } = await supabase
        .from('bots')
        .select('miniapp_config, encrypted_token')
        .eq('id', botId)
        .eq('owner_tg_id', senderId)
        .maybeSingle();
      const existingUrl = getCustomMiniAppUrl(currentBot);
      const explicitUrl = /(mini\s*app|mini\s*ilova|miniapp|web\s*app|domen|sayt)/i.test(text)
        ? extractUrlFromText(text)
        : '';
      const finalMiniAppUrl = explicitUrl || existingUrl;
      const nextMiniApp = finalMiniAppUrl ? { ...cfg.miniapp, url: finalMiniAppUrl } : cfg.miniapp;

      let { error: aiUpdateErr } = await supabase
        .from('bots')
        .update({
          start_text: cfg.start_text,
          ai_prompt: cfg.ai_prompt,
          ai_enabled: true,
          miniapp_config: nextMiniApp,
        })
        .eq('id', botId)
        .eq('owner_tg_id', senderId);

      if (aiUpdateErr) {
        const retry = await supabase
          .from('bots')
          .update({
            start_text: cfg.start_text,
            ai_prompt: cfg.ai_prompt,
            ai_enabled: true,
          })
          .eq('id', botId)
          .eq('owner_tg_id', senderId);
        aiUpdateErr = retry.error;
      }

      const aiColumnsReady = !aiUpdateErr;
      if (aiUpdateErr) {
        console.error('awaiting_ai_setup AI update fallback:', aiUpdateErr.message);
        const { error: startOnlyErr } = await supabase
          .from('bots')
          .update({ start_text: cfg.start_text })
          .eq('id', botId)
          .eq('owner_tg_id', senderId);
        if (startOnlyErr) {
          throw new Error("Bot sozlamalarini bazaga saqlab bo'lmadi");
        }
      }

      if (aiColumnsReady && explicitUrl && currentBot?.encrypted_token) {
        try {
          await syncBotMenuButton(decryptToken(currentBot.encrypted_token), explicitUrl);
        } catch {
          // non-blocking
        }
      }

      const effective = getEffectivePlan(owner);
      const allowedBtns = cfg.buttons.slice(0, effective.config.maxButtons);
      if (allowedBtns.length > 0) {
        await supabase.from('buttons').delete().eq('bot_id', botId);
        await supabase.from('buttons').insert(
          allowedBtns.map((b, i) => ({
            bot_id: botId,
            label: b.label,
            reply_text: b.reply_text,
            sort_order: i,
          }))
        );
      }

      await resetUserState(supabase, chatId).catch(() => {});
      await sendBotSticker(token, chatId, 'success');
      const btnSummary =
        allowedBtns.length > 0
          ? allowedBtns.map((b) => `• ${escapeHtml(b.label)}`).join('\n')
          : '—';
      const startPreview = escapeHtml(cfg.start_text.slice(0, 260)) + (cfg.start_text.length > 260 ? '…' : '');
      const summaryRows = [];
      if (finalMiniAppUrl) {
        summaryRows.push([{ text: '📱 Mini Ilovani ochish', web_app: { url: finalMiniAppUrl } }]);
      }
      summaryRows.push([
        { text: '🔄 AI bilan qayta sozlash', callback_data: `mb:aisetup:${botId}` },
        { text: '🐍 aiogram kodi', callback_data: `mb:aiogram:${botId}` },
      ]);
      await sendMessage(
        token,
        chatId,
        [
          '🎉 <b>AI botingizni muvaffaqiyatli sozladi!</b>',
          '',
          `👋 <b>/start matni:</b>\n${startPreview}`,
          '',
          `🔘 <b>Yaratilgan tugmalar (${allowedBtns.length} ta):</b>\n${btnSummary}`,
          finalMiniAppUrl ? `\n🌐 Mini App: <code>${escapeHtml(finalMiniAppUrl)}</code>` : null,
          '',
          aiColumnsReady
            ? '🤖 AI yordamchi: <b>YOQIQ</b>'
            : "⚠️ AI ustunlari bazada hali yo'q — <code>supabase_ai_migration.sql</code> ni Supabase SQL Editor'da ishga tushiring.",
        ]
          .filter((line) => line !== null)
          .join('\n'),
        {
          reply_markup: { inline_keyboard: summaryRows },
        }
      );
      await renderBotPanel(token, supabase, chatId, botId, senderId);
    } catch (err) {
      await resetUserState(supabase, chatId).catch(() => {});
      await sendMessage(
        token,
        chatId,
        `❌ AI sozlashda xatolik: ${escapeHtml(err instanceof Error ? err.message : 'xatolik')}`
      );
    }
    return true;
  }

  return false;
}
