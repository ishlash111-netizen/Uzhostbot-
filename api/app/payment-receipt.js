import Busboy from 'busboy';
import { authenticateRequest, getAdminTgIds, handleCors, sendJson } from '../../lib/auth.js';
import { formatMoney, getPlanConfig } from '../../lib/plans.js';
import { escapeHtml, sendPhotoBuffer } from '../../lib/telegram.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_RECEIPT_SIZE = 10 * 1024 * 1024; // 10 MB

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: req.headers,
      limits: {
        fileSize: MAX_RECEIPT_SIZE,
        files: 1,
        fields: 5,
        fieldSize: 500,
      },
    });

    let paymentId = '';
    let fileBuffer = null;
    let fileName = 'receipt.jpg';
    let mimeType = 'image/jpeg';
    let truncated = false;

    busboy.on('field', (name, value) => {
      if (name === 'payment_id') {
        paymentId = String(value || '').trim();
      }
    });

    busboy.on('file', (name, stream, info) => {
      if (name !== 'file') {
        stream.resume();
        return;
      }
      fileName = info.filename || 'receipt.jpg';
      mimeType = info.mimeType || 'image/jpeg';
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
      resolve({ paymentId, fileBuffer, fileName, mimeType, truncated });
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
  const adminIds = getAdminTgIds();
  const masterToken = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (adminIds.length === 0 || !masterToken) {
    return sendJson(res, 500, { error: 'ADMIN_TG_ID yoki MASTER_BOT_TOKEN sozlanmagan' });
  }

  let parsed;
  try {
    parsed = await parseMultipart(req);
  } catch (err) {
    console.error('payment-receipt parse error:', err);
    return sendJson(res, 400, { error: "Chek faylini o'qib bo'lmadi." });
  }

  if (parsed.truncated) {
    return sendJson(res, 413, { error: 'Rasm hajmi 10 MB dan oshmasligi kerak.' });
  }
  if (!parsed.paymentId || !parsed.fileBuffer || parsed.fileBuffer.length === 0) {
    return sendJson(res, 400, { error: "To'lov ID va chek rasmini yuboring." });
  }
  if (!String(parsed.mimeType).startsWith('image/')) {
    return sendJson(res, 400, { error: 'Faqat rasm formatidagi chek (JPG, PNG, WEBP) qabul qilinadi.' });
  }

  const { data: payment } = await supabase
    .from('payments')
    .select('*')
    .eq('id', parsed.paymentId)
    .eq('owner_tg_id', owner.tg_user_id)
    .maybeSingle();

  if (!payment) {
    return sendJson(res, 404, { error: "To'lov topilmadi" });
  }
  if (payment.status !== 'pending') {
    return sendJson(res, 400, { error: "Bu to'lov allaqachon yakunlangan." });
  }

  const planCfg = getPlanConfig(payment.plan);
  const caption = [
    "🧾 <b>Mini App orqali chek yuborildi!</b>",
    "",
    `👤 Foydalanuvchi: <b>${escapeHtml(owner.full_name)}</b>${owner.username ? ` (@${escapeHtml(owner.username)})` : ''}`,
    `📱 Telefon: <code>${escapeHtml(owner.phone || "ko'rsatilmagan")}</code>`,
    `🆔 TG ID: <code>${owner.tg_user_id}</code>`,
    `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b> (${payment.duration_days} kun)`,
    `💰 Summa: <b>${escapeHtml(formatMoney(payment.unique_amount))}</b>`,
    `🔖 To'lov ID: <code>${payment.id}</code>`,
  ].join('\n');

  const sendResults = await Promise.all(
    adminIds.map((aid) =>
      sendPhotoBuffer(
        masterToken,
        aid,
        parsed.fileBuffer,
        parsed.fileName,
        parsed.mimeType,
        caption,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Tasdiqlash', callback_data: `approve_pay:${payment.id}` },
                { text: '❌ Rad etish', callback_data: `reject_pay:${payment.id}` },
              ],
            ],
          },
        }
      )
    )
  );
  const okResult = sendResults.find((r) => r?.ok);
  const tgRes = okResult || sendResults[0];

  if (!okResult) {
    return sendJson(res, 502, {
      error: `Chekni adminga yuborishda xatolik: ${tgRes?.description || 'Telegram xatosi'}`,
    });
  }

  const photos = okResult.result?.photo;
  const savedFileId = Array.isArray(photos) && photos.length > 0 ? photos[photos.length - 1].file_id : 'sent';

  await supabase
    .from('payments')
    .update({ receipt_file_id: savedFileId })
    .eq('id', payment.id);

  return sendJson(res, 200, {
    ok: true,
    receipt_file_id: savedFileId,
  });
}
