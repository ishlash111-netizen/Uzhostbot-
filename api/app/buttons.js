import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { getEffectivePlan } from '../../lib/plans.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;

  async function verifyBotOwnership(botId) {
    if (!botId) return null;
    const { data: bot } = await supabase
      .from('bots')
      .select('id, owner_tg_id')
      .eq('id', botId)
      .eq('owner_tg_id', owner.tg_user_id)
      .maybeSingle();
    return bot;
  }

  if (req.method === 'GET') {
    const botId = String(req.query?.bot_id || '').trim();
    const bot = await verifyBotOwnership(botId);
    if (!bot) {
      return sendJson(res, 404, { error: 'Bot topilmadi' });
    }

    const { data: buttons, error } = await supabase
      .from('buttons')
      .select('id, bot_id, label, reply_text, sort_order, created_at')
      .eq('bot_id', bot.id)
      .order('sort_order', { ascending: true });

    if (error) {
      return sendJson(res, 500, { error: 'Tugmalarni olishda xatolik' });
    }

    return sendJson(res, 200, { buttons: buttons || [] });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const botId = String(body.bot_id || '').trim();
    const label = String(body.label || '').trim().slice(0, 64);
    const replyText = String(body.reply_text || '').trim().slice(0, 3000);

    if (!label || !replyText) {
      return sendJson(res, 400, { error: 'Tugma nomi va javob matnini kiriting' });
    }

    const bot = await verifyBotOwnership(botId);
    if (!bot) {
      return sendJson(res, 404, { error: 'Bot topilmadi' });
    }

    const effective = getEffectivePlan(owner);
    if (effective.isExpired) {
      return sendJson(res, 403, { error: 'Sinov muddati tugadi, Pro tarifini tanlang' });
    }

    const { count } = await supabase
      .from('buttons')
      .select('id', { count: 'exact', head: true })
      .eq('bot_id', bot.id);

    if ((count || 0) >= effective.config.maxButtons) {
      return sendJson(res, 403, {
        error: `Joriy tarif bo'yicha limit: ${effective.config.maxButtons} ta tugma.`,
      });
    }

    const { data: created, error } = await supabase
      .from('buttons')
      .insert({
        bot_id: bot.id,
        label,
        reply_text: replyText,
        sort_order: count || 0,
      })
      .select('id, bot_id, label, reply_text, sort_order, created_at')
      .single();

    if (error) {
      return sendJson(res, 500, { error: 'Tugmani saqlashda xatolik' });
    }

    return sendJson(res, 201, { button: created });
  }

  if (req.method === 'PATCH') {
    const body = await parseJsonBody(req);
    const buttonId = String(body.id || '').trim();
    if (!buttonId) {
      return sendJson(res, 400, { error: 'Tugma ID ko‘rsatilmagan' });
    }

    const { data: existing } = await supabase
      .from('buttons')
      .select('id, bot_id, bots!inner(owner_tg_id)')
      .eq('id', buttonId)
      .maybeSingle();

    if (!existing || Number(existing.bots?.owner_tg_id) !== owner.tg_user_id) {
      return sendJson(res, 404, { error: 'Tugma topilmadi' });
    }

    const updates = {};
    if (typeof body.label === 'string' && body.label.trim()) {
      updates.label = body.label.trim().slice(0, 64);
    }
    if (typeof body.reply_text === 'string' && body.reply_text.trim()) {
      updates.reply_text = body.reply_text.trim().slice(0, 3000);
    }
    if (typeof body.sort_order === 'number') {
      updates.sort_order = body.sort_order;
    }

    if (Object.keys(updates).length === 0) {
      return sendJson(res, 400, { error: "Yangilanadigan ma'lumot yo'q" });
    }

    const { data: updated, error } = await supabase
      .from('buttons')
      .update(updates)
      .eq('id', buttonId)
      .select('id, bot_id, label, reply_text, sort_order, created_at')
      .single();

    if (error) {
      return sendJson(res, 500, { error: 'Tugmani yangilashda xatolik' });
    }

    return sendJson(res, 200, { button: updated });
  }

  if (req.method === 'DELETE') {
    const body = await parseJsonBody(req);
    const buttonId = String(req.query?.id || body.id || '').trim();
    if (!buttonId) {
      return sendJson(res, 400, { error: 'Tugma ID ko‘rsatilmagan' });
    }

    const { data: existing } = await supabase
      .from('buttons')
      .select('id, bot_id, bots!inner(owner_tg_id)')
      .eq('id', buttonId)
      .maybeSingle();

    if (!existing || Number(existing.bots?.owner_tg_id) !== owner.tg_user_id) {
      return sendJson(res, 404, { error: 'Tugma topilmadi' });
    }

    await supabase.from('buttons').delete().eq('id', buttonId);
    return sendJson(res, 200, { ok: true, id: buttonId });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}
