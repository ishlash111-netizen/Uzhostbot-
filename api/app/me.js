import { authenticateRequest, handleCors, sendJson } from '../../lib/auth.js';
import { getAppSettings, getEffectivePlan, mergePlansWithSettings } from '../../lib/plans.js';
import { getMasterBotUsername } from '../../lib/telegram.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: "Faqat GET so'rov qabul qilinadi" });
  }

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, isAdmin, supabase } = auth;
  const effective = getEffectivePlan(owner);

  const { count: botsCount } = await supabase
    .from('bots')
    .select('id', { count: 'exact', head: true })
    .eq('owner_tg_id', owner.tg_user_id);

  const { data: payments } = await supabase
    .from('payments')
    .select('id, plan, billing_cycle, duration_days, base_amount, unique_amount, status, expires_at, paid_at, created_at')
    .eq('owner_tg_id', owner.tg_user_id)
    .order('created_at', { ascending: false })
    .limit(20);

  const [{ data: requests }, settings, masterBotUsername] = await Promise.all([
    supabase
      .from('bot_requests')
      .select('id, file_name, file_size, note, status, created_at')
      .eq('owner_tg_id', owner.tg_user_id)
      .order('created_at', { ascending: false })
      .limit(20),
    getAppSettings(supabase),
    getMasterBotUsername(),
  ]);
  const dynamicPlans = mergePlansWithSettings(settings);

  return sendJson(res, 200, {
    user: {
      tg_user_id: owner.tg_user_id,
      full_name: owner.full_name,
      username: owner.username,
      phone: owner.phone,
      is_registered: owner.is_registered,
      plan: owner.plan,
      effective_plan: effective.plan,
      plan_expires_at: owner.plan_expires_at,
      is_expired: effective.isExpired,
      days_left: effective.daysLeft,
      limits: {
        max_bots: effective.config.maxBots,
        max_buttons: effective.config.maxButtons,
        show_branding: effective.config.showBranding,
        broadcast_cooldown_ms: effective.config.broadcastCooldownMs,
      },
      last_broadcast_at: owner.last_broadcast_at,
      bots_count: botsCount || 0,
      is_admin: isAdmin,
    },
    master_bot_username: masterBotUsername,
    payment_card: settings.payment_card,
    card_holder: settings.card_holder,
    plans: dynamicPlans,
    payments: payments || [],
    bot_requests: requests || [],
  });
}
