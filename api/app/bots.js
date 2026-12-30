import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { decryptToken, encryptToken, generateWebhookSecret } from '../../lib/crypto.js';
import { getEffectivePlan } from '../../lib/plans.js';
import { generateBotConfig, isGroqConfigured } from '../../lib/groq.js';
import { generateAiogramBotPy } from '../../lib/aiogramGen.js';
import { getSupabase } from '../../lib/supabase.js';
import {
  deleteWebhook,
  escapeHtml,
  getCustomMiniAppUrl,
  getMasterBotUsername,
  getMe,
  normalizeMiniAppUrl,
  sendMasterMessage,
  setWebhook,
  syncBotMenuButton,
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

const UUID_REGEX = /^[0-9a-f-]{36}$/i;
const BOT_TOKEN_REGEX = /^\d{6,14}:[A-Za-z0-9_-]{30,50}$/;

function buildFallbackMiniApp(bot, buttons) {
  const cleanButtons = Array.isArray(buttons) ? buttons : [];
  return {
    title: bot.bot_name || `@${bot.bot_username}`,
    subtitle: String(bot.start_text || 'Rasmiy Telegram Mini Ilova').split('\n')[0].slice(0, 120),
    accent_color: '#0050CB',
    cta_text: "So'rov qoldirish",
    items: cleanButtons.slice(0, 8).map((b) => ({
      title: String(b.label || '').slice(0, 60),
      price: '',
      description: String(b.reply_text || '').slice(0, 180),
    })),
  };
}

async function handlePublicMiniApp(req, res) {
  const supabase = getSupabase();

  if (req.method === 'GET') {
    const botId = String(req.query?.id || '').trim();
    if (!UUID_REGEX.test(botId)) {
      return sendJson(res, 400, { error: "Noto'g'ri bot identifikatori" });
    }

    let { data: bot, error } = await supabase
      .from('bots')
      .select('id, bot_username, bot_name, start_text, ai_enabled, is_active, miniapp_config')
      .eq('id', botId)
      .maybeSingle();

    if (error) {
      const fallback = await supabase
        .from('bots')
        .select('id, bot_username, bot_name, start_text, is_active')
        .eq('id', botId)
        .maybeSingle();
      if (fallback.error) {
        return sendJson(res, 500, { error: "Ma'lumotni yuklab bo'lmadi" });
      }
      bot = fallback.data ? { ...fallback.data, ai_enabled: false, miniapp_config: null } : null;
    }

    if (!bot || !bot.is_active) {
      return sendJson(res, 404, { error: "Mini ilova topilmadi yoki vaqtincha to'xtatilgan" });
    }

    const { data: buttons } = await supabase
      .from('buttons')
      .select('id, label, reply_text, sort_order')
      .eq('bot_id', bot.id)
      .order('sort_order', { ascending: true });

    const miniapp =
      bot.miniapp_config && typeof bot.miniapp_config === 'object' && bot.miniapp_config.title
        ? bot.miniapp_config
        : buildFallbackMiniApp(bot, buttons || []);

    return sendJson(res, 200, {
      bot: {
        id: bot.id,
        bot_username: bot.bot_username,
        bot_name: bot.bot_name,
        start_text: bot.start_text,
        ai_enabled: Boolean(bot.ai_enabled),
      },
      miniapp,
      buttons: buttons || [],
    });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const botId = String(body.bot_id || '').trim();
    const customerName = String(body.name || '').trim().slice(0, 80);
    const customerPhone = String(body.phone || '').trim().slice(0, 40);
    const itemTitle = String(body.item_title || '').trim().slice(0, 120);
    const message = String(body.message || '').trim().slice(0, 600);

    if (!UUID_REGEX.test(botId)) {
      return sendJson(res, 400, { error: "Noto'g'ri bot identifikatori" });
    }
    if (!customerName && !customerPhone && !message) {
      return sendJson(res, 400, { error: 'Ism yoki telefon raqamingizni kiriting' });
    }

    const { data: bot } = await supabase
      .from('bots')
      .select('id, owner_tg_id, bot_username, is_active')
      .eq('id', botId)
      .maybeSingle();

    if (!bot || !bot.is_active) {
      return sendJson(res, 404, { error: 'Bot topilmadi yoki faol emas' });
    }

    const ownerText = [
      `🛒 <b>Mini Ilovadan yangi murojaat!</b> (@${escapeHtml(bot.bot_username)})`,
      '',
      itemTitle ? `📦 Tanlangan: <b>${escapeHtml(itemTitle)}</b>` : null,
      customerName ? `👤 Ism: <b>${escapeHtml(customerName)}</b>` : null,
      customerPhone ? `📱 Telefon: <code>${escapeHtml(customerPhone)}</code>` : null,
      message ? `💬 Izoh: ${escapeHtml(message)}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const sendRes = await sendMasterMessage(bot.owner_tg_id, ownerText);
    if (!sendRes?.ok) {
      return sendJson(res, 502, {
        error: "So'rovni yuborib bo'lmadi, bot egasiga to'g'ridan-to'g'ri yozing.",
      });
    }

    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  if (String(req.query?.action || '').trim() === 'miniapp') {
    return handlePublicMiniApp(req, res);
  }

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;

  if (req.method === 'GET' && String(req.query?.action || '').trim() === 'export_aiogram') {
    const botId = String(req.query?.bot_id || '').trim();
    if (!UUID_REGEX.test(botId)) {
      return sendJson(res, 400, { error: "Noto'g'ri bot identifikatori" });
    }

    let { data: bot, error } = await supabase
      .from('bots')
      .select('id, owner_tg_id, bot_username, bot_name, start_text, ai_enabled, ai_prompt, miniapp_config')
      .eq('id', botId)
      .eq('owner_tg_id', owner.tg_user_id)
      .maybeSingle();

    if (error) {
      const fallback = await supabase
        .from('bots')
        .select('id, owner_tg_id, bot_username, bot_name, start_text')
        .eq('id', botId)
        .eq('owner_tg_id', owner.tg_user_id)
        .maybeSingle();
      bot = fallback.data
        ? { ...fallback.data, ai_enabled: false, ai_prompt: '', miniapp_config: null }
        : null;
    }

    if (!bot) {
      return sendJson(res, 404, { error: 'Bot topilmadi' });
    }

    const { data: buttons } = await supabase
      .from('buttons')
      .select('id, label, reply_text, sort_order')
      .eq('bot_id', bot.id)
      .order('sort_order', { ascending: true });

    const miniAppUrl = getCustomMiniAppUrl(bot);
    const code = generateAiogramBotPy({
      botUsername: bot.bot_username,
      botName: bot.bot_name,
      startText: bot.start_text,
      buttons: buttons || [],
      aiEnabled: Boolean(bot.ai_enabled),
      aiPrompt: String(bot.ai_prompt || ''),
      miniAppUrl,
    });

    const safeFile = String(bot.bot_username || 'bot').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/x-python; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFile}_aiogram_bot.py"`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(code);
    return;
  }

  if (req.method === 'GET') {
    let { data: bots, error } = await supabase
      .from('bots')
      .select('id, owner_tg_id, bot_username, bot_name, start_text, ai_enabled, ai_prompt, miniapp_config, is_active, created_at')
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
      bots = (fallback.data || []).map((b) => ({
        ...b,
        ai_enabled: false,
        ai_prompt: '',
        miniapp_config: null,
      }));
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
          miniapp_url: getCustomMiniAppUrl(bot),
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

      // Preserve any custom Mini App URL the owner already attached
      const { data: existingMini } = await supabase
        .from('bots')
        .select('miniapp_config')
        .eq('id', bot.id)
        .maybeSingle();
      const preservedUrl = getCustomMiniAppUrl(existingMini);
      const nextMiniApp = preservedUrl ? { ...cfg.miniapp, url: preservedUrl } : cfg.miniapp;

      let { error: aiUpdateErr } = await supabase
        .from('bots')
        .update({
          start_text: cfg.start_text,
          ai_prompt: cfg.ai_prompt,
          ai_enabled: true,
          miniapp_config: nextMiniApp,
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

    // Mini App endi avtomatik ulanmaydi — faqat bot egasi o'zi domen/URL qo'shsa yoqiladi.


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

    let menuButtonUrlToSync = null;
    if (typeof body.miniapp_url === 'string') {
      const rawMiniUrl = body.miniapp_url.trim();
      if (!rawMiniUrl) {
        const { data: existingMini } = await supabase
          .from('bots')
          .select('miniapp_config')
          .eq('id', botId)
          .eq('owner_tg_id', owner.tg_user_id)
          .maybeSingle();
        const prev =
          existingMini?.miniapp_config && typeof existingMini.miniapp_config === 'object'
            ? existingMini.miniapp_config
            : {};
        const { url: _removed, ...rest } = prev;
        updates.miniapp_config = Object.keys(rest).length > 0 ? rest : null;
        menuButtonUrlToSync = '';
      } else {
        const cleanUrl = normalizeMiniAppUrl(rawMiniUrl);
        if (!cleanUrl) {
          return sendJson(res, 400, {
            error: "Mini App uchun to'g'ri domen yoki HTTPS havola kiriting (masalan: myshop.uz yoki https://myshop.uz).",
          });
        }
        const { data: existingMini } = await supabase
          .from('bots')
          .select('miniapp_config')
          .eq('id', botId)
          .eq('owner_tg_id', owner.tg_user_id)
          .maybeSingle();
        const prev =
          existingMini?.miniapp_config && typeof existingMini.miniapp_config === 'object'
            ? existingMini.miniapp_config
            : {};
        updates.miniapp_config = { ...prev, url: cleanUrl };
        menuButtonUrlToSync = cleanUrl;
      }
    }

    if (Object.keys(updates).length === 0) {
      return sendJson(res, 400, { error: "Yangilanadigan ma'lumot yo'q" });
    }

    const { data: updated, error } = await supabase
      .from('bots')
      .update(updates)
      .eq('id', botId)
      .eq('owner_tg_id', owner.tg_user_id)
      .select('id, owner_tg_id, bot_username, bot_name, start_text, ai_enabled, ai_prompt, miniapp_config, encrypted_token, is_active, created_at')
      .maybeSingle();

    if (error) {
      if (
        updates.ai_enabled !== undefined ||
        updates.ai_prompt !== undefined ||
        updates.miniapp_config !== undefined
      ) {
        return sendJson(res, 400, {
          error: "Avval Supabase SQL Editor'da supabase_ai_migration.sql ni ishga tushiring.",
        });
      }
      return sendJson(res, 500, { error: 'Botni yangilashda xatolik yuz berdi' });
    }

    if (!updated) {
      return sendJson(res, 404, { error: 'Bot topilmadi' });
    }

    if (menuButtonUrlToSync !== null && updated.encrypted_token) {
      try {
        const rawToken = decryptToken(updated.encrypted_token);
        await syncBotMenuButton(rawToken, menuButtonUrlToSync);
      } catch {
        // non-blocking menu button sync
      }
    }

    const { encrypted_token: _secret, ...safeUpdated } = updated;
    return sendJson(res, 200, {
      bot: {
        ...safeUpdated,
        ai_enabled: Boolean(safeUpdated.ai_enabled),
        ai_prompt: String(safeUpdated.ai_prompt || ''),
        miniapp_url: getCustomMiniAppUrl(safeUpdated),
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
