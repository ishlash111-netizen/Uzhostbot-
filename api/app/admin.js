import { authenticateRequest, getAdminTgId, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { decryptToken } from '../../lib/crypto.js';
import {
  calculateExtendedExpiry,
  formatCardNumber,
  formatMoney,
  getAppSettings,
  getPlanConfig,
  isMissingTableError,
} from '../../lib/plans.js';
import {
  deleteWebhook,
  escapeHtml,
  sendBotSticker,
  sendMasterMessage,
  sendPhoto,
} from '../../lib/telegram.js';

const BATCH_SIZE = 20;

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  if (!auth.isAdmin) {
    return sendJson(res, 403, { error: "Bu bo'lim faqat platforma administratori uchun yopiq." });
  }

  const { supabase } = auth;
  const masterToken = String(process.env.MASTER_BOT_TOKEN || '').trim();

  if (req.method === 'GET') {
    const nowIso = new Date().toISOString();
    await supabase
      .from('payments')
      .update({ status: 'expired' })
      .eq('status', 'pending')
      .lte('expires_at', nowIso);

    const [
      { count: usersCount },
      { count: botsCount },
      { count: activeBotsCount },
      { count: pendingPaymentsCount },
      { count: newRequestsCount },
      { data: paidAmounts },
      { data: payments },
      { data: requests },
      { data: users },
      { data: bots },
      settings,
    ] = await Promise.all([
      supabase.from('owners').select('id', { count: 'exact', head: true }),
      supabase.from('bots').select('id', { count: 'exact', head: true }),
      supabase.from('bots').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('bot_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      supabase.from('payments').select('unique_amount').eq('status', 'paid'),
      supabase
        .from('payments')
        .select('*, owners(full_name, username, phone)')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('bot_requests')
        .select('*, owners(full_name, username, phone, plan)')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('owners')
        .select('tg_user_id, full_name, username, phone, is_registered, plan, plan_expires_at, is_banned, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('bots')
        .select('id, owner_tg_id, bot_username, bot_name, is_active, created_at, owners(full_name, username)')
        .order('created_at', { ascending: false })
        .limit(200),
      getAppSettings(supabase),
    ]);

    const paidTotal = (paidAmounts || []).reduce(
      (acc, p) => acc + Number(p.unique_amount || 0),
      0
    );

    return sendJson(res, 200, {
      stats: {
        users_count: usersCount || 0,
        bots_count: botsCount || 0,
        active_bots_count: activeBotsCount || 0,
        pending_payments_count: pendingPaymentsCount || 0,
        new_requests_count: newRequestsCount || 0,
        revenue_total: paidTotal,
      },
      payments: payments || [],
      requests: requests || [],
      users: users || [],
      bots: bots || [],
      settings,
    });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const action = String(body.action || '').trim();

    if (action === 'approve_payment') {
      const paymentId = String(body.payment_id || '').trim();
      const { data: payment } = await supabase
        .from('payments')
        .select('*')
        .eq('id', paymentId)
        .maybeSingle();

      if (!payment || payment.status !== 'pending') {
        return sendJson(res, 400, { error: "Kutilayotgan to'lov topilmadi" });
      }

      const { data: updatedPay, error: payErr } = await supabase
        .from('payments')
        .update({ status: 'paid', confirmed_by: 'admin_panel', paid_at: new Date().toISOString() })
        .eq('id', payment.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (payErr || !updatedPay) {
        return sendJson(res, 409, { error: "To'lov allaqachon qayta ishlangan" });
      }

      const { data: owner } = await supabase
        .from('owners')
        .select('plan_expires_at')
        .eq('tg_user_id', payment.owner_tg_id)
        .maybeSingle();

      const newExpiry = calculateExtendedExpiry(owner?.plan_expires_at, payment.duration_days);

      await supabase
        .from('owners')
        .update({ plan: payment.plan, plan_expires_at: newExpiry })
        .eq('tg_user_id', payment.owner_tg_id);

      const planCfg = getPlanConfig(payment.plan);
      const expiryStr = new Date(newExpiry).toLocaleDateString('uz-UZ');
      if (masterToken) {
        await sendBotSticker(masterToken, payment.owner_tg_id, 'success');
      }
      await sendMasterMessage(
        payment.owner_tg_id,
        [
          "🎉 <b>To'lovingiz tasdiqlandi!</b>",
          "",
          `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b>`,
          `💰 Summa: <b>${escapeHtml(formatMoney(payment.unique_amount))}</b>`,
          `📅 Amal qilish muddati: <b>${escapeHtml(expiryStr)}</b>`,
          "",
          "🚀 Endi barcha imkoniyatlardan foydalanishingiz mumkin!",
        ].join('\n')
      );

      return sendJson(res, 200, { ok: true });
    }

    if (action === 'reject_payment') {
      const paymentId = String(body.payment_id || '').trim();
      const reason = String(body.reason || '').trim().slice(0, 500);
      const { data: payment } = await supabase
        .from('payments')
        .update({ status: 'rejected', confirmed_by: 'admin_panel' })
        .eq('id', paymentId)
        .eq('status', 'pending')
        .select('owner_tg_id')
        .maybeSingle();

      if (!payment) {
        return sendJson(res, 400, { error: "Kutilayotgan to'lov topilmadi" });
      }

      if (masterToken) {
        await sendBotSticker(masterToken, payment.owner_tg_id, 'warning');
      }
      const reasonLine = reason ? `\n\n📝 <b>Sabab:</b> ${escapeHtml(reason)}` : '';
      await sendMasterMessage(
        payment.owner_tg_id,
        `❌ <b>Afsuski, to'lovingiz tasdiqlanmadi.</b>${reasonLine}\n\nIltimos, ma'lumotlarni tekshirib qayta yuboring.`
      );

      return sendJson(res, 200, { ok: true });
    }

    if (action === 'send_receipt_to_admin') {
      const paymentId = String(body.payment_id || '').trim();
      const targetAdminId = auth.tgUser?.tg_user_id || getAdminTgId();
      if (!targetAdminId || !masterToken) {
        return sendJson(res, 500, { error: 'ADMIN_TG_ID yoki MASTER_BOT_TOKEN sozlanmagan' });
      }
      const { data: payment } = await supabase
        .from('payments')
        .select('*, owners(full_name, username, phone)')
        .eq('id', paymentId)
        .maybeSingle();

      if (!payment || !payment.receipt_file_id) {
        return sendJson(res, 404, { error: 'Chek rasmi topilmadi' });
      }
      const planCfg = getPlanConfig(payment.plan);
      const caption = [
        "🧾 <b>To'lov cheki (Admin so'rovi)</b>",
        `👤 ${escapeHtml(payment.owners?.full_name || payment.owner_tg_id)}`,
        `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b> • 💰 <b>${escapeHtml(formatMoney(payment.unique_amount))}</b>`,
        `🔖 ID: <code>${payment.id}</code>`,
      ].join('\n');

      const extra =
        payment.status === 'pending'
          ? {
              reply_markup: {
                inline_keyboard: [
                  [
                    { text: '✅ Tasdiqlash', callback_data: `approve_pay:${payment.id}` },
                    { text: '❌ Rad etish', callback_data: `reject_pay:${payment.id}` },
                  ],
                ],
              },
            }
          : {};

      const resPhoto = await sendPhoto(masterToken, targetAdminId, payment.receipt_file_id, caption, extra);
      if (!resPhoto.ok) {
        return sendJson(res, 502, { error: resPhoto.description || 'Chekni yuborib bo‘lmadi' });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'update_request_status') {
      const requestId = String(body.request_id || '').trim();
      const status = String(body.status || '').trim();
      const notifyUser = Boolean(body.notify_user);
      if (!['new', 'reviewed', 'done'].includes(status)) {
        return sendJson(res, 400, { error: "Noto'g'ri status" });
      }
      const { data: reqRow } = await supabase
        .from('bot_requests')
        .update({ status })
        .eq('id', requestId)
        .select('owner_tg_id, file_name')
        .maybeSingle();

      if (notifyUser && reqRow) {
        const statusMsg =
          status === 'done'
            ? `✅ <b>Arizangiz tayyor!</b>\n\n📁 Fayl: <code>${escapeHtml(reqRow.file_name)}</code>\n🚀 Botingiz ishga tushirildi.`
            : status === 'reviewed'
            ? `👀 <b>Arizangiz ko'rib chiqilmoqda!</b>\n\n📁 Fayl: <code>${escapeHtml(reqRow.file_name)}</code>\n⏳ Tez orada javob beramiz.`
            : `🆕 <b>Arizangiz holati yangilandi:</b> Yangi`;
        await sendMasterMessage(reqRow.owner_tg_id, statusMsg);
      }

      return sendJson(res, 200, { ok: true });
    }

    if (action === 'toggle_ban') {
      const tgUserId = Number(body.tg_user_id);
      const isBanned = Boolean(body.is_banned);
      await supabase
        .from('owners')
        .update({ is_banned: isBanned })
        .eq('tg_user_id', tgUserId);

      await sendMasterMessage(
        tgUserId,
        isBanned
          ? "🚫 <b>Hisobingiz administrator tomonidan bloklandi.</b>"
          : "✅ <b>Hisobingiz blokdan chiqarildi!</b>\nEndi platformadan bemalol foydalanishingiz mumkin."
      );
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'grant_plan') {
      const tgUserId = Number(body.tg_user_id);
      const plan = String(body.plan || 'pro');
      const days = Math.max(1, Math.min(3650, Number(body.days || 30)));
      if (!['free', 'pro', 'business'].includes(plan)) {
        return sendJson(res, 400, { error: "Noto'g'ri tarif" });
      }

      const { data: owner } = await supabase
        .from('owners')
        .select('plan_expires_at')
        .eq('tg_user_id', tgUserId)
        .maybeSingle();

      const newExpiry = calculateExtendedExpiry(owner?.plan_expires_at, days);
      await supabase
        .from('owners')
        .update({ plan, plan_expires_at: newExpiry, is_registered: true })
        .eq('tg_user_id', tgUserId);

      const planCfg = getPlanConfig(plan);
      const expiryStr = new Date(newExpiry).toLocaleDateString('uz-UZ');
      if (masterToken) {
        await sendBotSticker(masterToken, tgUserId, 'success');
      }
      await sendMasterMessage(
        tgUserId,
        `🎁 <b>Sizga administrator tomonidan tarif faollashtirildi!</b>\n\n💎 Tarif: <b>${escapeHtml(planCfg.name)}</b>\n⏳ Muddat: <b>${days} kun</b> (${escapeHtml(expiryStr)} gacha)`
      );

      return sendJson(res, 200, { ok: true, plan_expires_at: newExpiry });
    }

    if (action === 'revoke_plan') {
      const tgUserId = Number(body.tg_user_id);
      if (!Number.isSafeInteger(tgUserId) || tgUserId <= 0) {
        return sendJson(res, 400, { error: "Noto'g'ri foydalanuvchi ID" });
      }

      const { data: updatedOwner, error: revokeErr } = await supabase
        .from('owners')
        .update({ plan: 'free', plan_expires_at: null })
        .eq('tg_user_id', tgUserId)
        .select('tg_user_id')
        .maybeSingle();

      if (revokeErr || !updatedOwner) {
        return sendJson(res, 404, { error: 'Foydalanuvchi topilmadi' });
      }

      await sendMasterMessage(
        tgUserId,
        "ℹ️ <b>Obunangiz administrator tomonidan bekor qilindi.</b>\n\nQayta faollashtirish uchun Mini App’dagi <b>Tariflar</b> bo‘limidan foydalanishingiz mumkin."
      );

      return sendJson(res, 200, { ok: true });
    }

    if (action === 'toggle_bot') {
      const botId = String(body.bot_id || '').trim();
      const isActive = Boolean(body.is_active);
      const { data: bot } = await supabase
        .from('bots')
        .update({ is_active: isActive })
        .eq('id', botId)
        .select('id, owner_tg_id, bot_username, is_active')
        .maybeSingle();

      if (!bot) {
        return sendJson(res, 404, { error: 'Bot topilmadi' });
      }

      await sendMasterMessage(
        bot.owner_tg_id,
        isActive
          ? `▶️ <b>@${escapeHtml(bot.bot_username)}</b> botingiz administrator tomonidan faollashtirildi.`
          : `⏸️ <b>@${escapeHtml(bot.bot_username)}</b> botingiz administrator tomonidan vaqtincha to'xtatildi.`
      );

      return sendJson(res, 200, { ok: true, bot });
    }

    if (action === 'stop_all_bots') {
      const { data: updatedBots } = await supabase
        .from('bots')
        .update({ is_active: false })
        .eq('is_active', true)
        .select('id');

      return sendJson(res, 200, { ok: true, affected: (updatedBots || []).length });
    }

    if (action === 'start_all_bots') {
      const { data: updatedBots } = await supabase
        .from('bots')
        .update({ is_active: true })
        .eq('is_active', false)
        .select('id');

      return sendJson(res, 200, { ok: true, affected: (updatedBots || []).length });
    }

    if (action === 'delete_bot') {
      const botId = String(body.bot_id || '').trim();
      const { data: bot } = await supabase
        .from('bots')
        .select('id, owner_tg_id, bot_username, encrypted_token')
        .eq('id', botId)
        .maybeSingle();

      if (bot) {
        try {
          await deleteWebhook(decryptToken(bot.encrypted_token));
        } catch {
          // ignore webhook error when deleting
        }
        await supabase.from('bots').delete().eq('id', bot.id);
        await sendMasterMessage(
          bot.owner_tg_id,
          `🗑️ <b>@${escapeHtml(bot.bot_username)}</b> botingiz administrator tomonidan o'chirildi.`
        );
      }

      return sendJson(res, 200, { ok: true });
    }

    if (action === 'send_dm') {
      const tgUserId = Number(body.tg_user_id);
      const text = String(body.text || '').trim().slice(0, 3500);
      if (!tgUserId || !text) {
        return sendJson(res, 400, { error: 'Foydalanuvchi ID va xabar matnini kiriting' });
      }
      const resMsg = await sendMasterMessage(
        tgUserId,
        `📩 <b>Admin xabari:</b>\n\n${escapeHtml(text)}`
      );
      if (!resMsg.ok) {
        return sendJson(res, 502, { error: resMsg.description || 'Xabar yuborilmadi' });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'broadcast_all') {
      const target = String(body.target || 'all').trim();
      const text = String(body.text || '').trim().slice(0, 3500);
      if (!text) {
        return sendJson(res, 400, { error: 'Xabar matnini kiriting' });
      }

      let query = supabase.from('owners').select('tg_user_id, plan, is_registered, is_banned');
      if (target === 'registered') {
        query = query.eq('is_registered', true);
      } else if (target === 'paid') {
        query = query.in('plan', ['pro', 'business']);
      } else if (target === 'free') {
        query = query.eq('plan', 'free');
      }

      const { data: targets } = await query;
      const recipients = (targets || []).filter((u) => !u.is_banned);

      const formatted = `📢 <b>BotHost Uz yangiligi:</b>\n\n${escapeHtml(text)}`;
      let sent = 0;
      let failed = 0;

      for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
        const batch = recipients.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.map((u) => sendMasterMessage(u.tg_user_id, formatted))
        );
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value?.ok) sent += 1;
          else failed += 1;
        }
      }

      return sendJson(res, 200, {
        ok: true,
        total: recipients.length,
        sent,
        failed,
      });
    }

    if (action === 'update_settings') {
      const rawCard = String(body.payment_card ?? '').trim();
      const cardDigits = rawCard.replace(/\D/g, '');
      if (rawCard && (cardDigits.length < 12 || cardDigits.length > 20)) {
        return sendJson(res, 400, {
          error: "Karta raqami noto'g'ri (12–20 ta raqam bo'lishi kerak).",
        });
      }
      const formattedCard = rawCard ? formatCardNumber(cardDigits) : '';
      const cardHolder = String(body.card_holder ?? '').trim().slice(0, 80);

      const parsePrice = (val, label) => {
        const num = Number(val);
        if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1000 || num > 100000000) {
          return { error: `${label} 1 000 dan 100 000 000 so'm gacha butun son bo'lishi kerak.` };
        }
        return { value: num };
      };

      const proMonthly = parsePrice(body.pro_monthly_price, 'Pro oylik narxi');
      if (proMonthly.error) return sendJson(res, 400, { error: proMonthly.error });
      const proYearly = parsePrice(body.pro_yearly_price, 'Pro yillik narxi');
      if (proYearly.error) return sendJson(res, 400, { error: proYearly.error });
      const bizMonthly = parsePrice(body.business_monthly_price, 'Business oylik narxi');
      if (bizMonthly.error) return sendJson(res, 400, { error: bizMonthly.error });
      const bizYearly = parsePrice(body.business_yearly_price, 'Business yillik narxi');
      if (bizYearly.error) return sendJson(res, 400, { error: bizYearly.error });

      const payload = {
        id: 'default',
        payment_card: formattedCard,
        card_holder: cardHolder,
        pro_monthly_price: proMonthly.value,
        pro_yearly_price: proYearly.value,
        business_monthly_price: bizMonthly.value,
        business_yearly_price: bizYearly.value,
        updated_at: new Date().toISOString(),
      };

      const { data: saved, error: saveErr } = await supabase
        .from('app_settings')
        .upsert(payload, { onConflict: 'id' })
        .select('payment_card, card_holder, pro_monthly_price, pro_yearly_price, business_monthly_price, business_yearly_price, updated_at')
        .single();

      if (saveErr) {
        if (isMissingTableError(saveErr)) {
          return sendJson(res, 503, {
            error: "Supabase bazasida 'app_settings' jadvali hali yaratilmagan. schema.sql dagi yangi SQL kodini Supabase SQL Editor da ishga tushiring.",
          });
        }
        console.error('app_settings upsert error:', saveErr);
        return sendJson(res, 500, { error: 'Sozlamalarni saqlashda xatolik yuz berdi' });
      }

      return sendJson(res, 200, {
        ok: true,
        settings: { ...saved, table_ready: true },
      });
    }

    return sendJson(res, 400, { error: "Noma'lum amal" });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}
