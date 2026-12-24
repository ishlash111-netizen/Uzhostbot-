import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  AppTab,
  BotItem,
  BotRequestItem,
  PaymentItem,
  UserProfile,
} from './types';
import { api, ApiError } from './lib/api';
import { getInitData, initTelegramApp } from './lib/telegram';
import { FloatingNav } from './components/FloatingNav';
import { ContactGate } from './components/ContactGate';
import { BotsScreen } from './components/BotsScreen';
import { BotDetailScreen } from './components/BotDetailScreen';
import { PlansScreen } from './components/PlansScreen';
import { GuideScreen } from './components/GuideScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { AdminPage } from './components/AdminPage';
import { Toast, type ToastMessage } from './components/Toast';

const PREVIEW_USER: UserProfile = {
  tg_user_id: 0,
  full_name: 'BotHost Uz Foydalanuvchi',
  username: null,
  phone: null,
  is_registered: true,
  plan: 'free',
  effective_plan: 'free',
  plan_expires_at: null,
  is_expired: false,
  days_left: 7,
  limits: {
    max_bots: 1,
    max_buttons: 5,
    show_branding: true,
    broadcast_cooldown_ms: 7 * 24 * 60 * 60 * 1000,
  },
  last_broadcast_at: null,
  bots_count: 0,
  is_admin: false,
};

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [activeTab, setActiveTab] = useState<AppTab>('bots');
  const [selectedBot, setSelectedBot] = useState<BotItem | null>(null);

  const [loading, setLoading] = useState(true);
  const [isPreview, setIsPreview] = useState(false);
  const [user, setUser] = useState<UserProfile>(PREVIEW_USER);
  const [masterBotUsername, setMasterBotUsername] = useState('BotHostUzBot');
  const [paymentCard, setPaymentCard] = useState('');
  const [bots, setBots] = useState<BotItem[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [botRequests, setBotRequests] = useState<BotRequestItem[]>([]);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const navigate = useCallback((path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setPathname(path);
  }, []);

  useEffect(() => {
    initTelegramApp();
    const handlePop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const loadAppData = useCallback(async (): Promise<boolean> => {
    const initData = getInitData();
    if (!initData) {
      setIsPreview(true);
      setLoading(false);
      return false;
    }

    try {
      const [meRes, botsRes] = await Promise.all([api.getMe(), api.getBots()]);
      setUser(meRes.user);
      setMasterBotUsername(meRes.master_bot_username || 'BotHostUzBot');
      setPaymentCard(meRes.payment_card || '');
      setPayments(meRes.payments || []);
      setBotRequests(meRes.bot_requests || []);
      setBots(botsRes.bots || []);
      setIsPreview(false);
      return meRes.user.is_registered;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 404 || err.status === 0)) {
        setIsPreview(true);
      } else {
        showToast('error', err instanceof ApiError ? err.message : "Ma'lumotlar yuklanmadi.");
      }
      return false;
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (pathname.startsWith('/admin')) {
      setLoading(false);
      return;
    }
    loadAppData();
  }, [pathname, loadAppData]);

  // /admin alohida route — begona foydalanuvchi uchun yopiq ekran
  if (pathname.startsWith('/admin')) {
    return (
      <>
        <Toast toast={toast} onClose={() => setToast(null)} />
        <AdminPage onBackHome={() => navigate('/')} onToast={showToast} />
      </>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-white flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  // Ro'yxatdan o'tmagan foydalanuvchi uchun toza oq ekranda kontakt tugmasi
  if (!isPreview && !user.is_registered) {
    return (
      <>
        <Toast toast={toast} onClose={() => setToast(null)} />
        <ContactGate
          masterBotUsername={masterBotUsername}
          onRegisteredCheck={loadAppData}
          onError={(msg) => showToast('error', msg)}
        />
      </>
    );
  }

  const handleBotUpdated = (updated: BotItem) => {
    setBots((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    setSelectedBot((prev) => (prev && prev.id === updated.id ? updated : prev));
  };

  const handleBotDeleted = (botId: string) => {
    setBots((prev) => prev.filter((b) => b.id !== botId));
    setSelectedBot(null);
    loadAppData();
  };

  return (
    <div className="min-h-screen w-full bg-white text-[#0F172A]">
      <Toast toast={toast} onClose={() => setToast(null)} />

      <main className="w-full max-w-md mx-auto px-5 pt-4 pb-safe-nav flex flex-col gap-5">
        {selectedBot && activeTab === 'bots' ? (
          <BotDetailScreen
            bot={selectedBot}
            user={user}
            isPreview={isPreview}
            onBack={() => setSelectedBot(null)}
            onBotUpdated={handleBotUpdated}
            onBotDeleted={handleBotDeleted}
            onToast={showToast}
          />
        ) : activeTab === 'bots' ? (
          <BotsScreen
            user={user}
            bots={bots}
            botRequests={botRequests}
            loading={false}
            isPreview={isPreview}
            onOpenBot={(bot) => setSelectedBot(bot)}
            onOpenPlans={() => setActiveTab('plans')}
            onRefresh={async () => {
              await loadAppData();
            }}
            onToast={showToast}
          />
        ) : activeTab === 'plans' ? (
          <PlansScreen
            user={user}
            masterBotUsername={masterBotUsername}
            paymentCard={paymentCard}
            isPreview={isPreview}
            onPaymentCreated={async () => {
              await loadAppData();
            }}
            onToast={showToast}
          />
        ) : activeTab === 'guide' ? (
          <GuideScreen />
        ) : (
          <ProfileScreen
            user={user}
            payments={payments}
            onOpenAdmin={() => navigate('/admin')}
          />
        )}
      </main>

      <FloatingNav
        activeTab={activeTab}
        onChange={(tab) => {
          setSelectedBot(null);
          setActiveTab(tab);
        }}
      />
    </div>
  );
}
