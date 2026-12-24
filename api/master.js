import { getSupabase } from '../lib/supabase.js';
import { safeEqual } from '../lib/crypto.js';
import { getAdminTgId, isAdminTgId, parseJsonBody, sendJson } from '../lib/auth.js';
import { calculateExtendedExpiry, formatMoney, getPlanConfig } from '../lib/plans.js';
import {
  answerCallbackQuery,
  callTelegram,
  editMessageCaption,
  escapeHtml,
  getMe,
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
        const [meRes, hookRes, infoRes, menuRes, dbCheck] = await Promise.all([
          getMe(token),
          setWebhook(token, webhookUrl, expectedSecret),
          callTelegram(token, 'getWebhookInfo'),
          callTelegram(token, 'setChatMenuButton', {
            menu_button: {
              type: 'web_app',
              text: 'BotHost Uz',
              web_app: { url: getAppUrl() },
            },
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
        admin_tg_id: Boolean(getAdminTgId()),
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

    // 1. /admin buyrug'i — faqat ADMIN_TG_ID uchun
    if (/^\/admin(@\w+)?(\s|$)/i.test(text)) {
      if (!isAdminTgId(senderId)) {
        await sendMessage(token, chatId, "Bu bo'lim faqat platforma administratori uchun yopiq.");
        return sendJson(res, 200, { ok: true });
      }
      const adminUrl = `${getAppUrl()}/admin`;
      await sendMessage(
        token,
        chatId,
        `<b>BotHost Uz — Admin panel</b>\n\nBoshqaruv panelini quyidagi tugma orqali oching:\n${escapeHtml(adminUrl)}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: 'Admin panelni ochish',
                  web_app: { url: adminUrl },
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
          "Iltimos, faqat <b>o'zingizga tegishli</b> telefon raqamingizni tugma orqali yuboring."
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

      const messageText = wasRegistered
        ? "Telefon raqamingiz yangilandi. Mini App'ni ochishingiz mumkin."
        : "Tabriklaymiz! Ro'yxatdan muvaffaqiyatli o'tdingiz.\n\nSizga <b>7 kunlik Free sinov muddati</b> faollashtirildi. Endi Mini App orqali birinchi botingizni ulang:";

      await sendMessage(token, chatId, messageText, {
        reply_markup: { remove_keyboard: true },
      });

      await sendMessage(token, chatId, 'BotHost Uz boshqaruv panelini ochish:', {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: 'Mini Appni ochish',
                web_app: { url: getAppUrl() },
              },
            ],
          ],
        },
      });
      return sendJson(res, 200, { ok: true });
    }

    // 3. /start buyrug'i
    if (/^\/start(@\w+)?(\s|$)/i.test(text)) {
      const appUrl = getAppUrl();
      if (!owner?.is_registered) {
        await sendMessage(
          token,
          chatId,
          "<b>BotHost Uz</b> platformasiga xush kelibsiz!\n\nDavom etish va <b>7 kunlik bepul sinov muddatini</b> faollashtirish uchun telefon raqamingizni yuboring:",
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

      const welcomeHint = isAdminTgId(senderId)
        ? "\n\nAdmin panel uchun <code>/admin</code> buyrug'ini yuboring."
        : '';

      await sendMessage(
        token,
        chatId,
        `Xush kelibsiz, <b>${escapeHtml(fullName)}</b>!\nBotlaringizni boshqarish, tariflarni ko'rish yoki tayyor bot faylini yuborish uchun Mini Appni oching:${welcomeHint}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: 'BotHost Uz — Ochish',
                  web_app: { url: appUrl },
                },
              ],
            ],
          },
        }
      );
      return sendJson(res, 200, { ok: true });
    }

    // 4. To'lov cheki (photo) yuborilsa -> adminga uzatish
    if (message.photo && message.photo.length > 0) {
      const adminId = getAdminTgId();
      if (!adminId) {
        await sendMessage(token, chatId, "Admin sozlamalari hali yakunlanmagan.");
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

      const photoFileId = message.photo[message.photo.length - 1].file_id;

      if (!pendingPayment) {
        await sendMessage(
          token,
          chatId,
          "Sizda hozircha kutilayotgan to'lov arizasi topilmadi.\nAvval Mini App'dagi <b>Tariflar</b> bo'limidan tarif tanlab, to'lov yarating."
        );
        return sendJson(res, 200, { ok: true });
      }

      await supabase
        .from('payments')
        .update({ receipt_file_id: photoFileId })
        .eq('id', pendingPayment.id);

      const planCfg = getPlanConfig(pendingPayment.plan);
      const caption = [
        "<b>Yangi to'lov cheki</b>",
        `Foydalanuvchi: <b>${escapeHtml(fullName)}</b>${username ? ` (@${escapeHtml(username)})` : ''}`,
        `Telefon: <code>${escapeHtml(owner?.phone || "ko'rsatilmagan")}</code>`,
        `TG ID: <code>${senderId}</code>`,
        `Tarif: <b>${escapeHtml(planCfg.name)}</b> (${pendingPayment.duration_days} kun)`,
        `Summa: <b>${escapeHtml(formatMoney(pendingPayment.unique_amount))}</b>`,
        `To'lov ID: <code>${pendingPayment.id}</code>`,
      ].join('\n');

      await sendPhoto(token, adminId, photoFileId, caption, {
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Tasdiqlash', callback_data: `approve_pay:${pendingPayment.id}` },
              { text: 'Rad etish', callback_data: `reject_pay:${pendingPayment.id}` },
            ],
          ],
        },
      });

      await sendMessage(
        token,
        chatId,
        "Chekingiz adminga yuborildi. Tasdiqlangach, sizga darhol xabar beramiz."
      );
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
    await answerCallbackQuery(token, query.id, "Sizda ruxsat yo'q", true);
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
    await answerCallbackQuery(token, query.id, "To'lov topilmadi", true);
    return;
  }

  if (payment.status !== 'pending') {
    await answerCallbackQuery(token, query.id, `Bu to'lov allaqachon: ${payment.status}`, true);
    return;
  }

  if (isApprove) {
    const { data: owner } = await supabase
      .from('owners')
      .select('plan_expires_at, plan')
      .eq('tg_user_id', payment.owner_tg_id)
      .maybeSingle();

    const newExpiry = calculateExtendedExpiry(owner?.plan_expires_at, payment.duration_days);

    const { error: payErr } = await supabase
      .from('payments')
      .update({
        status: 'paid',
        confirmed_by: 'admin_bot',
        paid_at: new Date().toISOString(),
      })
      .eq('id', payment.id)
      .eq('status', 'pending');

    if (payErr) {
      await answerCallbackQuery(token, query.id, 'Xatolik yuz berdi', true);
      return;
    }

    await supabase
      .from('owners')
      .update({
        plan: payment.plan,
        plan_expires_at: newExpiry,
      })
      .eq('tg_user_id', payment.owner_tg_id);

    const planCfg = getPlanConfig(payment.plan);
    const expiryDateStr = new Date(newExpiry).toLocaleDateString('uz-UZ');

    await sendMessage(
      token,
      payment.owner_tg_id,
      `To'lovingiz tasdiqlandi!\n\nTarif: <b>${escapeHtml(planCfg.name)}</b>\nAmal qilish muddati: <b>${escapeHtml(expiryDateStr)}</b>`
    );

    if (chatId && messageId) {
      await editMessageCaption(
        token,
        chatId,
        messageId,
        `${query.message.caption || ''}\n\n<b>Holat:</b> Tasdiqlandi`
      );
    }

    await answerCallbackQuery(token, query.id, "To'lov tasdiqlandi!");
  } else {
    await supabase
      .from('payments')
      .update({ status: 'rejected', confirmed_by: 'admin_bot' })
      .eq('id', payment.id)
      .eq('status', 'pending');

    await sendMessage(
      token,
      payment.owner_tg_id,
      "Afsuski, to'lov chekingiz tasdiqlanmadi. Iltimos, summani tekshirib qayta yuboring yoki qo'llab-quvvatlashga murojaat qiling."
    );

    if (chatId && messageId) {
      await editMessageCaption(
        token,
        chatId,
        messageId,
        `${query.message.caption || ''}\n\n<b>Holat:</b> Rad etildi`
      );
    }

    await answerCallbackQuery(token, query.id, "To'lov rad etildi");
  }
}
