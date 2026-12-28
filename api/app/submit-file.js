import Busboy from 'busboy';
import { authenticateRequest, getAdminTgIds, handleCors, sendJson } from '../../lib/auth.js';
import { getPlanConfig } from '../../lib/plans.js';
import { escapeHtml, sendDocumentBuffer, sendMessage } from '../../lib/telegram.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15 MB
const ALLOWED_EXTENSIONS = new Set(['.py', '.js', '.zip', '.txt', '.json']);
const BOT_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,}$/;

function getExtension(fileName) {
  const idx = String(fileName || '').lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx).toLowerCase();
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: req.headers,
      limits: {
        fileSize: MAX_FILE_SIZE,
        files: 1,
        fields: 5,
        fieldSize: 4000,
      },
    });

    let note = '';
    let botToken = '';
    let fileBuffer = null;
    let fileName = '';
    let mimeType = 'application/octet-stream';
    let truncated = false;

    busboy.on('field', (name, value) => {
      if (name === 'note') {
        note = String(value || '').trim().slice(0, 1000);
      } else if (name === 'bot_token') {
        botToken = String(value || '').trim().slice(0, 120);
      }
    });

    busboy.on('file', (name, stream, info) => {
      if (name !== 'file') {
        stream.resume();
        return;
      }
      const rawName = String(info.filename || 'bot_file.py').trim();
      fileName = rawName || 'bot_file.py';
      mimeType = info.mimeType || 'application/octet-stream';
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('limit', () => {
        truncated = true;
      });
      stream.on('end', () => {
        fileBuffer = Buffer.concat(chunks);
      });
    });

    busboy.on('error', reject);
    busboy.on('finish', () => {
      resolve({ note, botToken, fileBuffer, fileName, mimeType, truncated });
    });

    req.pipe(busboy);
  });
}

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: "Faqat POST so'rov qabul qilinadi" });
  }

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;
  if (!owner.is_registered) {
    return sendJson(res, 403, { error: "Avval telefon raqamingiz bilan ro'yxatdan o'ting" });
  }

  const adminIds = getAdminTgIds();
  const masterToken = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (adminIds.length === 0 || !masterToken) {
    return sendJson(res, 500, { error: 'ADMIN_TG_ID yoki MASTER_BOT_TOKEN sozlanmagan' });
  }

  let parsed;
  try {
    parsed = await parseMultipart(req);
  } catch (parseErr) {
    console.error('submit-file multipart parse error:', parseErr);
    return sendJson(res, 400, { error: "Faylni o'qib bo'lmadi. Iltimos, qayta urinib ko'ring." });
  }

  if (parsed.truncated) {
    return sendJson(res, 413, { error: "Fayl hajmi 15 MB dan oshmasligi kerak." });
  }

  if (!parsed.fileBuffer || parsed.fileBuffer.length === 0) {
    return sendJson(res, 400, { error: 'Iltimos, bot faylini tanlang.' });
  }

  const ext = getExtension(parsed.fileName);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return sendJson(res, 400, {
      error: "Ruxsat etilgan formatlar: .py, .js, .zip, .txt, .json",
    });
  }

  if (parsed.botToken && !BOT_TOKEN_REGEX.test(parsed.botToken)) {
    return sendJson(res, 400, {
      error: "Bot token formati noto'g'ri. Masalan: 1234567890:AAH...",
    });
  }

  const planCfg = getPlanConfig(owner.plan);
  const dateStr = new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' });

  const headerLines = [
    "📁 <b>Yangi bot fayli arizasi!</b>",
    "",
    `👤 Ism: <b>${escapeHtml(owner.full_name)}</b>`,
    `🔗 Username: ${owner.username ? `@${escapeHtml(owner.username)}` : "yo'q"}`,
    `📱 Telefon: <code>${escapeHtml(owner.phone || "ko'rsatilmagan")}</code>`,
    `🆔 TG ID: <code>${owner.tg_user_id}</code>`,
    `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b>`,
    `📅 Sana: ${escapeHtml(dateStr)}`,
    `📦 Fayl: <code>${escapeHtml(parsed.fileName)}</code> (${formatFileSize(parsed.fileBuffer.length)})`,
  ];

  const baseCaption = headerLines.join('\n');
  let caption = baseCaption;
  let sendNoteSeparately = false;

  if (parsed.note) {
    const escapedNote = escapeHtml(parsed.note);
    const fullCaption = `${baseCaption}\n\n<b>Shart / sharh:</b>\n${escapedNote}`;
    if (fullCaption.length <= 1020) {
      caption = fullCaption;
    } else {
      caption = `${baseCaption}\n\n<i>Shart / sharh quyidagi xabarda to'liq yuborildi.</i>`;
      sendNoteSeparately = true;
    }
  }

  // Barcha adminlarga yuboriladi (diskda saqlanmaydi)
  const sendResults = await Promise.all(
    adminIds.map((aid) =>
      sendDocumentBuffer(
        masterToken,
        aid,
        parsed.fileBuffer,
        parsed.fileName,
        parsed.mimeType,
        caption
      )
    )
  );
  const okResults = sendResults.filter((r) => r?.ok);
  const tgRes = okResults[0] || sendResults[0];

  if (okResults.length === 0) {
    console.error('sendDocument to admins failed:', sendResults);
    const reason =
      tgRes?.error_code === 400 && String(tgRes?.description || '').toLowerCase().includes('chat not found')
        ? "Admin hali asosiy botga /start bosmagan."
        : tgRes?.description || 'Telegram xatoligi';
    return sendJson(res, 502, {
      error: `Faylni adminga yuborishda xatolik: ${reason}`,
    });
  }

  if (sendNoteSeparately && parsed.note) {
    await Promise.allSettled(
      adminIds.map((aid) =>
        sendMessage(
          masterToken,
          aid,
          `<b>Shart / sharh (TG ID: <code>${owner.tg_user_id}</code>, fayl: <code>${escapeHtml(parsed.fileName)}</code>):</b>\n\n${escapeHtml(parsed.note)}`
        )
      )
    );
  }

  // Bot token bazaga saqlanmaydi — faqat Telegram orqali adminga yuboriladi
  if (parsed.botToken) {
    await Promise.allSettled(
      adminIds.map((aid) =>
        sendMessage(
          masterToken,
          aid,
          [
            "🔑 <b>Fayl bilan yuborilgan Bot Token</b>",
            `👤 ${escapeHtml(owner.full_name)} (ID: <code>${owner.tg_user_id}</code>)`,
            `📦 Fayl: <code>${escapeHtml(parsed.fileName)}</code>`,
            `🤖 Token: <code>${escapeHtml(parsed.botToken)}</code>`,
            "",
            "<i>Bu token bazaga saqlanmadi.</i>",
          ].join('\n')
        )
      )
    );
  }

  // Bazaga faqat metadata saqlanadi (faylning o'zi saqlanmaydi)
  const { data: savedRequest, error: insertError } = await supabase
    .from('bot_requests')
    .insert({
      owner_tg_id: owner.tg_user_id,
      file_name: parsed.fileName.slice(0, 255),
      file_size: parsed.fileBuffer.length,
      note: parsed.note || null,
      status: 'new',
    })
    .select('id, file_name, file_size, note, status, created_at')
    .single();

  if (insertError) {
    console.error('bot_requests insert error:', insertError);
    return sendJson(res, 500, { error: "Fayl yuborildi, ammo metadata saqlanmadi" });
  }

  return sendJson(res, 201, {
    ok: true,
    request: savedRequest,
  });
}
