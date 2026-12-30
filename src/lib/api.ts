import { getInitData } from './telegram';
import type {
  AdminDashboardData,
  BillingCycle,
  BotButton,
  BotItem,
  BotRequestItem,
  MeResponse,
  PaymentItem,
  PlanId,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const initData = getInitData();
  const headers = new Headers(options.headers || {});
  if (initData) {
    headers.set('X-Telegram-Init-Data', initData);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError("Server bilan bog'lanishda xatolik yuz berdi.", 0);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError("API serveri hali ulanmagan (Vercel muhitida ishlaydi).", response.status);
  }

  const data = await response.json();
  if (!response.ok) {
    throw new ApiError(data?.error || 'Kutilmagan xatolik yuz berdi.', response.status);
  }

  return data as T;
}

export const api = {
  getMe: () => requestJson<MeResponse>('/api/app/me'),

  getBots: () => requestJson<{ bots: BotItem[] }>('/api/app/bots'),

  createBot: (token: string, startText: string, aiDescription?: string) =>
    requestJson<{
      bot: BotItem;
      ai_setup?: {
        status: 'skipped' | 'done' | 'partial' | 'not_configured' | 'failed';
        buttons_count: number;
        error: string | null;
      };
    }>('/api/app/bots', {
      method: 'POST',
      body: JSON.stringify({
        token,
        start_text: startText,
        ai_description: aiDescription?.trim() || undefined,
      }),
    }),

  updateBot: (
    id: string,
    updates: {
      start_text?: string;
      is_active?: boolean;
      ai_enabled?: boolean;
      ai_prompt?: string;
      miniapp_url?: string;
    }
  ) =>
    requestJson<{ bot: BotItem }>('/api/app/bots', {
      method: 'PATCH',
      body: JSON.stringify({ id, ...updates }),
    }),

  aiSetupBot: (botId: string, description: string) =>
    requestJson<{
      ok: boolean;
      ai_columns_ready: boolean;
      start_text: string;
      ai_prompt: string;
      ai_enabled: boolean;
      buttons_count: number;
    }>('/api/app/bots', {
      method: 'POST',
      body: JSON.stringify({ action: 'ai_setup', bot_id: botId, description }),
    }),

  deleteBot: (id: string) =>
    requestJson<{ ok: boolean; id: string }>(`/api/app/bots?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getButtons: (botId: string) =>
    requestJson<{ buttons: BotButton[] }>(`/api/app/buttons?bot_id=${encodeURIComponent(botId)}`),

  createButton: (botId: string, label: string, replyText: string) =>
    requestJson<{ button: BotButton }>('/api/app/buttons', {
      method: 'POST',
      body: JSON.stringify({ bot_id: botId, label, reply_text: replyText }),
    }),

  updateButton: (id: string, label: string, replyText: string) =>
    requestJson<{ button: BotButton }>('/api/app/buttons', {
      method: 'PATCH',
      body: JSON.stringify({ id, label, reply_text: replyText }),
    }),

  deleteButton: (id: string) =>
    requestJson<{ ok: boolean; id: string }>(`/api/app/buttons?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  broadcast: (botId: string, text: string) =>
    requestJson<{ ok: boolean; total: number; sent: number; blocked: number; failed: number }>(
      '/api/app/broadcast',
      {
        method: 'POST',
        body: JSON.stringify({ bot_id: botId, text }),
      }
    ),

  createPayment: (plan: 'pro' | 'business', billingCycle: BillingCycle) =>
    requestJson<{
      payment: PaymentItem;
      reused?: boolean;
      payment_card: string;
      card_holder?: string;
      master_bot_username: string;
      instructions: string;
    }>('/api/app/payments', {
      method: 'POST',
      body: JSON.stringify({ plan, billing_cycle: billingCycle }),
    }),

  getPaymentStatus: (paymentId: string) =>
    requestJson<{ payment: PaymentItem }>(`/api/app/payments?id=${encodeURIComponent(paymentId)}`),

  cancelPayment: (paymentId: string) =>
    requestJson<{ ok: boolean; payment: PaymentItem }>('/api/app/payments', {
      method: 'POST',
      body: JSON.stringify({ action: 'cancel', payment_id: paymentId }),
    }),

  uploadPaymentReceipt: (paymentId: string, file: File) => {
    const form = new FormData();
    form.append('payment_id', paymentId);
    form.append('file', file);
    return requestJson<{ ok: boolean; receipt_file_id: string }>('/api/app/payment-receipt', {
      method: 'POST',
      body: form,
    });
  },

  submitBotFile: (file: File, note: string, botToken?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (botToken && botToken.trim()) {
      form.append('bot_token', botToken.trim());
    }
    if (note.trim()) {
      form.append('note', note.trim());
    }
    return requestJson<{ ok: boolean; request: BotRequestItem }>('/api/app/submit-file', {
      method: 'POST',
      body: form,
    });
  },

  getAdminData: () => requestJson<AdminDashboardData>('/api/app/admin'),

  adminAction: (payload: {
    action:
      | 'approve_payment'
      | 'reject_payment'
      | 'send_receipt_to_admin'
      | 'update_request_status'
      | 'toggle_ban'
      | 'grant_plan'
      | 'revoke_plan'
      | 'toggle_bot'
      | 'stop_all_bots'
      | 'start_all_bots'
      | 'delete_bot'
      | 'send_dm'
      | 'broadcast_all'
      | 'update_settings';
    payment_id?: string;
    reason?: string;
    request_id?: string;
    status?: 'new' | 'reviewed' | 'done';
    notify_user?: boolean;
    tg_user_id?: number;
    is_banned?: boolean;
    plan?: PlanId;
    days?: number;
    bot_id?: string;
    is_active?: boolean;
    text?: string;
    target?: 'all' | 'registered' | 'paid' | 'free';
    payment_card?: string;
    card_holder?: string;
    pro_monthly_price?: number;
    pro_yearly_price?: number;
    business_monthly_price?: number;
    business_yearly_price?: number;
  }) =>
    requestJson<{
      ok: boolean;
      total?: number;
      sent?: number;
      failed?: number;
      affected?: number;
      settings?: import('../types').AppSettings;
    }>('/api/app/admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminBroadcast: (
    target: 'all' | 'registered' | 'paid' | 'free',
    text: string,
    file?: File | null
  ) => {
    const form = new FormData();
    form.append('target', target);
    if (text.trim()) {
      form.append('text', text.trim());
    }
    if (file) {
      form.append('file', file);
    }
    return requestJson<{ ok: boolean; total: number; sent: number; failed: number }>(
      '/api/app/admin-broadcast',
      {
        method: 'POST',
        body: form,
      }
    );
  },
};

export function formatMoneyUz(amount: number): string {
  return `${Math.round(amount || 0)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so'm`;
}

export function formatDateUz(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
