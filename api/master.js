import { getSupabase } from '../lib/supabase.js';
import { safeEqual } from '../lib/crypto.js';
import { getAdminTgIds, isAdminTgId, parseJsonBody, sendJson } from '../lib/auth.js';
import { calculateExtendedExpiry, formatMoney, getEffectivePlan, getPlanConfig } from '../lib/plans.js';
import {
  answerCallbackQuery,
  callTelegram,
  copyMessage,
  editMessageCaption,
  editMessageText,
  escapeHtml,
  getMe,
  sendBotSticker,
  sendMessage,
  sendPhoto,
  setWebhook,
} from '../lib/telegram.js';

function getAppUrl() {
  const raw = String(process.env.APP_URL || 'https://bothost-uz-app.vercel.app').trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, '');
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
          {
            text: '🚀 BotHost Uz — Ochish',
            web_app: { url: appUrl },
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

      await sendMessage(
        token,
        chatId,
        [
          `👋 <b>Salom, ${escapeHtml(fullName)}!</b>`,
          "",
          "<blockquote>⚡ <b>BotHost Uz imkoniyatlari:</b>\n🤖 Tezkor Bot Konstruktori\n📁 Tayyor bot faylini (.py/.js/.zip) joylash\n📢 Obunachilarga ommaviy rassilka\n💳 Qulay va avtomatik to'lov tizimi</blockquote>",
          "",
          "👇 Boshlash uchun quyidagi tugmani bosing:",
        ].join('\n'),
        {
          reply_markup: {
            inline_keyboard: inlineRows,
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
