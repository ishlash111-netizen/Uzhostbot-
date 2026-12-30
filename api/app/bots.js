import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { decryptToken, encryptToken, generateWebhookSecret } from '../../lib/crypto.js';
import { getEffectivePlan } from '../../lib/plans.js';
import { generateBotConfig, isGroqConfigured } from '../../lib/groq.js';
import { callTelegram, deleteWebhook, getMasterBotUsername, getMe, setWebhook } from '../../lib/telegram.js';

function getAppUrl() {
  const raw = String(process.env.APP_URL || 'https://bothost-uz-app.vercel.app').trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, '');
}

const BOT_TOKEN_REGEX = /^\d{6,14}:[A-Za-z0-9_-]{30,50}$/;

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;

  if (req.method === 'GET') {
    let { data: bots, error } = await supabase
      .from('bots')
      .select('id, owner_tg_id, bot_username, bot_name, start_text, ai_enabled, ai_prompt, is_active, created_at')
      .eq('owner_tg_id', owner.tg_user_id)
      .order('created_at', { ascending: false });

    if (error) {
      const fallback = await supabase
        .from('bots')
        .select('id, owner_tg_id, bot_username, bot_name, start_text, is_active, created_at')
        .eq('owner_tg_id', owner.tg_user_id)
        .order('created_at', { ascending: false });
      if (fallback.error) {
        return sendJson(res, 500, { error: "Botlar ro'yxatini olishda xatolik" });
      }
      bots = (fallback.data || []).map((b) => ({ ...b, ai_enabled: false, ai_prompt: '' }));
    }

    const enriched = await Promise.all(
      (bots || []).map(async (bot) => {
        const [{ count: usersCount }, { count: buttonsCount }] = await Promise.all([
          supabase
            .from('bot_users')
            .select('id', { count: 'exact', head: true })
            .eq('bot_id', bot.id),
          supabase
            .from('buttons')
            .select('id', { count: 'exact', head: true })
            .eq('bot_id', bot.id),
        ]);
        return {
          ...bot,
          ai_enabled: Boolean(bot.ai_enabled),
          ai_prompt: String(bot.ai_prompt || ''),
          users_count: usersCount || 0,
          buttons_count: buttonsCount || 0,
        };
      })
    );

    return sendJson(res, 200, { bots: enriched });
  }

  if (req.method === 'POST') {
    if (!owner.is_registered) {
      return sendJson(res, 403, { error: "Avval telefon raqamingiz bilan ro'yxatdan o'ting" });
    }

    const effective = getEffectivePlan(owner);
    if (effective.isExpired) {
      return sendJson(res, 403, { error: 'Sinov muddati tugadi, Pro tarifini tanlang' });
    }

    const body = await parseJsonBody(req);

    if (body.action === 'ai_setup') {
      if (!isGroqConfigured()) {
        return sendJson(res, 503, { error: 'GROQ_API_KEY hali Vercelda sozlanmagan.' });
      }

      const botId = String(body.bot_id || '').trim();
      const description = String(body.description || '').trim();
      if (!botId || !description) {
        return sendJson(res, 400, { error: 'Bot ID va biznes tavsifini kiriting.' });
      }

      const { data: bot } = await supabase
        .from('bots')
        .select('id, owner_tg_id, bot_username')
        .eq('id', botId)
        .eq('owner_tg_id', owner.tg_user_id)
        .maybeSingle();

      if (!bot) {
        return sendJson(res, 404, { error: 'Bot topilmadi' });
      }

      let cfg;
      try {
        cfg = await generateBotConfig(description);
      } catch (err) {
        return sendJson(res, 502, {
          error: err instanceof Error ? err.message : "Groq AI bilan bog'lanib bo'lmadi",
        });
      }

      let { error: aiUpdateErr } = await supabase
        .from('bots')
        .update({
          start_text: cfg.start_text,
          ai_prompt: cfg.ai_prompt,
          ai_enabled: true,
          miniapp_config: cfg.miniapp,
        })
        .eq('id', bot.id)
        .eq('owner_tg_id', owner.tg_user_id);

      if (aiUpdateErr) {
        const retry = await supabase
          .from('bots')
          .update({
            start_text: cfg.start_text,
            ai_prompt: cfg.ai_prompt,
            ai_enabled: true,
          })
          .eq('id', bot.id)
          .eq('owner_tg_id', owner.tg_user_id);
        aiUpdateErr = retry.error;
      }

      const aiColumnsReady = !aiUpdateErr;
      if (aiUpdateErr) {
        await supabase
          .from('bots')
          .update({ start_text: cfg.start_text })
          .eq('id', bot.id)
          .eq('owner_tg_id', owner.tg_user_id);
      }

      const allowedBtns = cfg.buttons.slice(0, effective.config.maxButtons);
      if (allowedBtns.length > 0) {
        await supabase.from('buttons').delete().eq('bot_id', bot.id);
        await supabase.from('buttons').insert(
          allowedBtns.map((b, i) => ({
            bot_id: bot.id,
            label: b.label,
            reply_text: b.reply_text,
            sort_order: i,
          }))
        );
      }

      return sendJson(res, 200, {
        ok: true,
        ai_columns_ready: aiColumnsReady,
        start_text: cfg.start_text,
        ai_prompt: cfg.ai_prompt,
        ai_enabled: aiColumnsReady,
        buttons_count: allowedBtns.length,
      });
    }

    const rawToken = String(body.token || '').trim();
    const startText = String(body.start_text || 'Assalomu alaykum! Botimizga xush kelibsiz.').trim().slice(0, 2000);
    const aiDescription = String(body.ai_description || '').trim().slice(0, 1000);

    if (!BOT_TOKEN_REGEX.test(rawToken)) {
      return sendJson(res, 400, { error: "Bot token formati noto'g'ri. @BotFather dan olingan tokenni kiriting." });
    }

    const masterToken = String(process.env.MASTER_BOT_TOKEN || '').trim();
    if (masterToken && rawToken === masterToken) {
      return sendJson(res, 400, {
        error: "Asosiy platforma botini konstruktorga ulab bo'lmaydi. @BotFather dan boshqa bot yarating.",
      });
    }

    const { count: currentCount } = await supabase
      .from('bots')
      .select('id', { count: 'exact', head: true })
      .eq('owner_tg_id', owner.tg_user_id);

    if ((currentCount || 0) >= effective.config.maxBots) {
      return sendJson(res, 403, {
        error: `Joriy tarif bo'yicha limit: ${effective.config.maxBots} ta bot. Ko'proq bot ulash uchun tarifni yangilang.`,
      });
    }

    const meRes = await getMe(rawToken);
    if (!meRes.ok || !meRes.result?.username) {
      return sendJson(res, 400, { error: "Token yaroqsiz yoki Telegram serveri bilan bog'lanib bo'lmadi." });
    }

    const botUsername = meRes.result.username;
    const botName = meRes.result.first_name || botUsername;

    const masterUsername = (await getMasterBotUsername()).toLowerCase();
    if (masterUsername && botUsername.toLowerCase() === masterUsername) {
      return sendJson(res, 400, {
        error: "Asosiy platforma botini konstruktorga ulab bo'lmaydi. Boshqa bot tokenini kiriting.",
      });
    }

    const { data: existingBot } = await supabase
      .from('bots')
      .select('id')
      .ilike('bot_username', botUsername)
      .maybeSingle();

    if (existingBot) {
      return sendJson(res, 409, { error: `@${botUsername} allaqachon platformaga ulangan.` });
    }

    let encryptedToken;
    try {
      encryptedToken = encryptToken(rawToken);
    } catch (encErr) {
      return sendJson(res, 500, {
        error: encErr instanceof Error ? encErr.message : "ENCRYPTION_KEY noto'g'ri sozlangan",
      });
    }
    const webhookSecret = generateWebhookSecret();

    const { data: insertedBot, error: insertError } = await supabase
      .from('bots')
      .insert({
        owner_tg_id: owner.tg_user_id,
        bot_username: botUsername,
        bot_name: botName,
        encrypted_token: encryptedToken,
        webhook_secret: webhookSecret,
        start_text: startText,
        is_active: true,
      })
      .select('id, owner_tg_id, bot_username, bot_name, start_text, is_active, created_at')
      .single();

    if (insertError || !insertedBot) {
      return sendJson(res, 500, { error: 'Botni bazaga saqlashda xatolik yuz berdi' });
    }

    const webhookUrl = `${getAppUrl()}/api/bot/${insertedBot.id}`;
    const hookRes = await setWebhook(rawToken, webhookUrl, webhookSecret);
    if (!hookRes.ok) {
      await supabase.from('bots').delete().eq('id', insertedBot.id);
      return sendJson(res, 502, {
        error: `Webhook ulanmadi: ${hookRes.description || 'noma’lum xatolik'}`,
      });
    }

    const miniAppUrl = `${getAppUrl()}/b/${insertedBot.id}`;
    await callTelegram(rawToken, 'setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: '📱 Ilovani ochish',
        web_app: { url: miniAppUrl },
      },
    }).catch(() => {});

    let finalStartText = insertedBot.start_text;
    let aiEnabled = false;
    let aiPrompt = '';
    let createdButtonsCount = 0;
    let aiSetupStatus = 'skipped';
    let aiSetupError = null;

    if (aiDescription) {
      if (!isGroqConfigured()) {
        aiSetupStatus = 'not_configured';
        aiSetupError = 'GROQ_API_KEY hali Vercelda sozlanmagan.';
      } else {
        try {
          const cfg = await generateBotConfig(aiDescription);
          let { error: aiUpdateErr } = await supabase
            .from('bots')
            .update({
              start_text: cfg.start_text,
              ai_prompt: cfg.ai_prompt,
              ai_enabled: true,
              miniapp_config: cfg.miniapp,
            })
            .eq('id', insertedBot.id)
            .eq('owner_tg_id', owner.tg_user_id);

          if (aiUpdateErr) {
            const retry = await supabase
              .from('bots')
              .update({
                start_text: cfg.start_text,
                ai_prompt: cfg.ai_prompt,
                ai_enabled: true,
              })
              .eq('id', insertedBot.id)
              .eq('owner_tg_id', owner.tg_user_id);
            aiUpdateErr = retry.error;
          }

          finalStartText = cfg.start_text;
          aiPrompt = cfg.ai_prompt;

          if (aiUpdateErr) {
            await supabase
              .from('bots')
              .update({ start_text: cfg.start_text })
              .eq('id', insertedBot.id)
              .eq('owner_tg_id', owner.tg_user_id);
            aiSetupStatus = 'partial';
            aiSetupError = "AI ustunlari bazada hali yo'q (supabase_ai_migration.sql ni ishga tushiring).";
          } else {
            aiEnabled = true;
            aiSetupStatus = 'done';
          }

          const allowedBtns = cfg.buttons.slice(0, effective.config.maxButtons);
          if (allowedBtns.length > 0) {
            const { error: btnErr } = await supabase.from('buttons').insert(
              allowedBtns.map((b, i) => ({
                bot_id: insertedBot.id,
                label: b.label,
                reply_text: b.reply_text,
                sort_order: i,
              }))
            );
            if (!btnErr) createdButtonsCount = allowedBtns.length;
          }
        } catch (aiErr) {
          aiSetupStatus = 'failed';
          aiSetupError = aiErr instanceof Error ? aiErr.message : 'AI sozlashda xatolik';
        }
      }
    }

    return sendJson(res, 201, {
      bot: {
        ...insertedBot,
        start_text: finalStartText,
        ai_enabled: aiEnabled,
        ai_prompt: aiPrompt,
        users_count: 0,
        buttons_count: createdButtonsCount,
      },
      ai_setup: {
        status: aiSetupStatus,
        buttons_count: createdButtonsCount,
        error: aiSetupError,
      },
    });
  }

  if (req.method === 'PATCH') {
    const body = await parseJsonBody(req);
    const botId = String(body.id || '').trim();
    if (!botId) {
      return sendJson(res, 400, { error: 'Bot ID ko‘rsatilmagan' });
    }

    const updates = {};
    if (typeof body.start_text === 'string') {
      const trimmedStart = body.start_text.trim().slice(0, 2000);
      if (!trimmedStart) {
        return sendJson(res, 400, { error: "/start matni bo'sh bo'lishi mumkin emas" });
      }
      updates.start_text = trimmedStart;
    }
    if (typeof body.is_active === 'boolean') {
      if (body.is_active && getEffectivePlan(owner).isExpired) {
        return sendJson(res, 403, { error: "Obuna muddati tugagan. Botni yoqish uchun tarifni yangilang." });
      }
      updates.is_active = body.is_active;
    }
    if (typeof body.ai_enabled === 'boolean') {
      updates.ai_enabled = body.ai_enabled;
    }
    if (typeof body.ai_prompt === 'string') {
      updates.ai_prompt = body.ai_prompt.trim().slice(0, 2500);
    }

    if (Object.keys(updates).length === 0) {
      return sendJson(res, 400, { error: "Yangilanadigan ma'lumot yo'q" });
    }

    const { data: updated, error } = await supabase
      .from('bots')
      .update(updates)
      .eq('id', botId)
      .eq('owner_tg_id', owner.tg_user_id)
      .select('id, owner_tg_id, bot_username, bot_name, start_text, ai_enabled, ai_prompt, is_active, created_at')
      .maybeSingle();

    if (error) {
      if (updates.ai_enabled !== undefined || updates.ai_prompt !== undefined) {
        return sendJson(res, 400, {
          error: "Avval Supabase SQL Editor'da supabase_ai_migration.sql ni ishga tushiring.",
        });
      }
      return sendJson(res, 500, { error: 'Botni yangilashda xatolik yuz berdi' });
    }

    if (!updated) {
      return sendJson(res, 404, { error: 'Bot topilmadi' });
    }

    return sendJson(res, 200, {
      bot: {
        ...updated,
        ai_enabled: Boolean(updated.ai_enabled),
        ai_prompt: String(updated.ai_prompt || ''),
      },
    });
  }

  if (req.method === 'DELETE') {
    const body = await parseJsonBody(req);
    const botId = String(req.query?.id || body.id || '').trim();
    if (!botId) {
      return sendJson(res, 400, { error: 'Bot ID ko‘rsatilmagan' });
    }

    const { data: bot } = await supabase
      .from('bots')
      .select('id, encrypted_token')
      .eq('id', botId)
      .eq('owner_tg_id', owner.tg_user_id)
      .maybeSingle();

    if (!bot) {
      return sendJson(res, 404, { error: 'Bot topilmadi' });
    }

    try {
      const rawToken = decryptToken(bot.encrypted_token);
      await deleteWebhook(rawToken);
    } catch {
      // Token o'zgargan bo'lsa ham bazadan o'chirishga ruxsat beramiz
    }

    await supabase.from('bots').delete().eq('id', bot.id).eq('owner_tg_id', owner.tg_user_id);

    return sendJson(res, 200, { ok: true, id: bot.id });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}
