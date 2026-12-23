import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { decryptToken } from '../../lib/crypto.js';
import { calculateExtendedExpiry, formatMoney, getPlanConfig } from '../../lib/plans.js';
import { deleteWebhook, escapeHtml, sendMasterMessage } from '../../lib/telegram.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  if (!auth.isAdmin) {
    return sendJson(res, 403, { error: "Bu bo'lim faqat platforma administratori uchun yopiq." });
  }

  const { supabase } = auth;

  if (req.method === 'GET') {
    const [
      { count: usersCount },
      { count: botsCount },
      { count: activeBotsCount },
      { count: pendingPaymentsCount },
      { count: newRequestsCount },
      { data: payments },
      { data: requests },
      { data: users },
      { data: bots },
    ] = await Promise.all([
      supabase.from('owners').select('id', { count: 'exact', head: true }),
      supabase.from('bots').select('id', { count: 'exact', head: true }),
      supabase.from('bots').select('id', { count: 'exact', head: true }).eq('is_active', true),
      supabase.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('bot_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      supabase
        .from('payments')
        .select('*, owners(full_name, username, phone)')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('bot_requests')
        .select('*, owners(full_name, username, phone, plan)')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('owners')
        .select('tg_user_id, full_name, username, phone, is_registered, plan, plan_expires_at, is_banned, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('bots')
        .select('id, owner_tg_id, bot_username, bot_name, is_active, created_at, owners(full_name, username)')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const paidTotal = (payments || [])
      .filter((p) => p.status === 'paid')
      .reduce((acc, p) => acc + Number(p.unique_amount || 0), 0);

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

      const { data: owner } = await supabase
        .from('owners')
        .select('plan_expires_at')
        .eq('tg_user_id', payment.owner_tg_id)
        .maybeSingle();

      const newExpiry = calculateExtendedExpiry(owner?.plan_expires_at, payment.duration_days);

      await supabase
        .from('payments')
        .update({ status: 'paid', confirmed_by: 'admin_panel', paid_at: new Date().toISOString() })
        .eq('id', payment.id)
        .eq('status', 'pending');

      await supabase
        .from('owners')
        .update({ plan: payment.plan, plan_expires_at: newExpiry })
        .eq('tg_user_id', payment.owner_tg_id);

      const planCfg = getPlanConfig(payment.plan);
      await sendMasterMessage(
        payment.owner_tg_id,
        `To'lovingiz tasdiqlandi!\nTarif: <b>${escapeHtml(planCfg.name)}</b>\nSumma: <b>${escapeHtml(formatMoney(payment.unique_amount))}</b>`
      );

      return sendJson(res, 200, { ok: true });
    }

    if (action === 'reject_payment') {
      const paymentId = String(body.payment_id || '').trim();
      const { data: payment } = await supabase
        .from('payments')
        .update({ status: 'rejected', confirmed_by: 'admin_panel' })
        .eq('id', paymentId)
        .eq('status', 'pending')
        .select('owner_tg_id')
        .maybeSingle();

      if (payment) {
        await sendMasterMessage(
          payment.owner_tg_id,
          "Afsuski, to'lovingiz tasdiqlanmadi. Iltimos, ma'lumotlarni tekshirib qayta yuboring."
        );
      }

      return sendJson(res, 200, { ok: true });
    }

    if (action === 'update_request_status') {
      const requestId = String(body.request_id || '').trim();
      const status = String(body.status || '').trim();
      if (!['new', 'reviewed', 'done'].includes(status)) {
        return sendJson(res, 400, { error: "Noto'g'ri status" });
      }
      await supabase.from('bot_requests').update({ status }).eq('id', requestId);
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'toggle_ban') {
      const tgUserId = Number(body.tg_user_id);
      const isBanned = Boolean(body.is_banned);
      await supabase
        .from('owners')
        .update({ is_banned: isBanned })
        .eq('tg_user_id', tgUserId);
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

      return sendJson(res, 200, { ok: true, plan_expires_at: newExpiry });
    }

    if (action === 'delete_bot') {
      const botId = String(body.bot_id || '').trim();
      const { data: bot } = await supabase
        .from('bots')
        .select('id, encrypted_token')
        .eq('id', botId)
        .maybeSingle();

      if (bot) {
        try {
          await deleteWebhook(decryptToken(bot.encrypted_token));
        } catch {
          // ignore webhook error when deleting
        }
        await supabase.from('bots').delete().eq('id', bot.id);
      }

      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 400, { error: "Noma'lum amal" });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}
