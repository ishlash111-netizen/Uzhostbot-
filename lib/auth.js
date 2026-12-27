import crypto from 'node:crypto';
import { getSupabase } from './supabase.js';

const MAX_INIT_DATA_AGE_SECONDS = 24 * 60 * 60;

export function getAdminTgIds() {
  const candidates = [
    process.env.ADMIN_TG_ID,
    process.env.ADMIN_TG_ID_2,
    process.env.ADMIN_TG_IDS,
  ];
  const ids = new Set();
  for (const raw of candidates) {
    if (!raw) continue;
    const parts = String(raw)
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (/^\d+$/.test(part)) {
        const num = Number(part);
        if (Number.isSafeInteger(num) && num > 0) {
          ids.add(num);
        }
      }
    }
  }
  return Array.from(ids);
}

export function getAdminTgId() {
  const ids = getAdminTgIds();
  return ids.length > 0 ? ids[0] : null;
}

export function isAdminTgId(tgUserId) {
  const id = Number(tgUserId);
  if (!Number.isSafeInteger(id) || id <= 0) return false;
  return getAdminTgIds().includes(id);
}

export function verifyTelegramInitData(initDataRaw) {
  const botToken = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (!botToken || !initDataRaw || typeof initDataRaw !== 'string') {
    return null;
  }

  const params = new URLSearchParams(initDataRaw);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
    return null;
  }

  params.delete('hash');

  const pairs = [];
  for (const [key, value] of params.entries()) {
    pairs.push(`${key}=${value}`);
  }
  pairs.sort((a, b) => a.localeCompare(b));
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const computedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();

  const providedHash = Buffer.from(hash, 'hex');
  if (computedHash.length !== providedHash.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(computedHash, providedHash)) {
    return null;
  }

  const authDate = Number(params.get('auth_date') || '0');
  const nowSec = Math.floor(Date.now() / 1000);
  if (!authDate || nowSec - authDate > MAX_INIT_DATA_AGE_SECONDS || authDate > nowSec + 300) {
    return null;
  }

  const userRaw = params.get('user');
  if (!userRaw) return null;

  try {
    const user = JSON.parse(userRaw);
    if (!user || !user.id) return null;
    return {
      tg_user_id: Number(user.id),
      first_name: String(user.first_name || '').trim(),
      last_name: String(user.last_name || '').trim(),
      full_name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || 'Foydalanuvchi',
      username: user.username ? String(user.username).trim() : null,
      auth_date: authDate,
    };
  } catch {
    return null;
  }
}

export async function authenticateRequest(req, res) {
  const initData =
    req.headers['x-telegram-init-data'] ||
    (req.headers.authorization?.startsWith('tma ')
      ? req.headers.authorization.slice(4)
      : '');

  const verified = verifyTelegramInitData(initData);
  if (!verified) {
    sendJson(res, 401, {
      error: "Telegram autentifikatsiyasi tasdiqlanmadi. Ilovani Telegram orqali oching.",
    });
    return null;
  }

  const supabase = getSupabase();
  let { data: owner, error } = await supabase
    .from('owners')
    .select('*')
    .eq('tg_user_id', verified.tg_user_id)
    .maybeSingle();

  if (error) {
    console.error('Supabase owners select error:', error);
    sendJson(res, 500, {
      error: `Baza xatosi: ${error.message || error.code || "noma'lum"}`,
    });
    return null;
  }

  if (!owner) {
    const { data: created, error: insertError } = await supabase
      .from('owners')
      .insert({
        tg_user_id: verified.tg_user_id,
        full_name: verified.full_name,
        username: verified.username,
        is_registered: false,
        plan: 'free',
        plan_expires_at: null,
      })
      .select('*')
      .single();

    if (insertError) {
      console.error('Supabase owners insert error:', insertError);
      sendJson(res, 500, {
        error: `Profil yaratish xatosi: ${insertError.message || insertError.code || "noma'lum"}`,
      });
      return null;
    }
    owner = created;
  } else if (
    owner.full_name !== verified.full_name ||
    owner.username !== verified.username
  ) {
    const { data: updated } = await supabase
      .from('owners')
      .update({
        full_name: verified.full_name,
        username: verified.username,
      })
      .eq('tg_user_id', verified.tg_user_id)
      .select('*')
      .single();
    if (updated) owner = updated;
  }

  if (owner.is_banned && !isAdminTgId(owner.tg_user_id)) {
    sendJson(res, 403, { error: 'Hisobingiz bloklangan. Yordam uchun admin bilan bog‘laning.' });
    return null;
  }

  return {
    tgUser: verified,
    owner,
    isAdmin: isAdminTgId(verified.tg_user_id),
    supabase,
  };
}

export async function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }

  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    const MAX_BODY = 2 * 1024 * 1024;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        req.destroy();
        resolve({});
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export function handleCors(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}
