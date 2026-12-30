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
import { AmbientGlassBackground } from './components/BrandLogo';
import { AppHeader } from './components/AppHeader';
import { FloatingNav } from './components/FloatingNav';
import { ContactGate } from './components/ContactGate';
import { HomeScreen } from './components/HomeScreen';
import { BotsScreen } from './components/BotsScreen';
import { BotDetailScreen } from './components/BotDetailScreen';
import { PlansScreen } from './components/PlansScreen';
import { ProfileScreen } from './components/ProfileScreen';
import { AdminPage } from './components/AdminPage';
import { BotMiniAppView } from './components/BotMiniAppView';
import { Toast, type ToastMessage } from './components/Toast';

const PREVIEW_USER: UserProfile = {
  tg_user_id: 0,
  full_name: 'UzHosting Foydalanuvchi',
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
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/miniapp')
      ? 'services'
      : 'home'
  );
  const [selectedBot, setSelectedBot] = useState<BotItem | null>(null);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [addSheetMode, setAddSheetMode] = useState<'constructor' | 'file'>('constructor');
  const [paymentSheetOpen, setPaymentSheetOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [isPreview, setIsPreview] = useState(false);
  const [user, setUser] = useState<UserProfile>(PREVIEW_USER);
  const [masterBotUsername, setMasterBotUsername] = useState('');
  const [paymentCard, setPaymentCard] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [planPrices, setPlanPrices] = useState({
    pro: { monthlyPrice: 20000, yearlyPrice: 199000 },
    business: { monthlyPrice: 59000, yearlyPrice: 590000 },
  });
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
      setMasterBotUsername(meRes.master_bot_username || '');
      setPaymentCard(meRes.payment_card || '');
      setCardHolder(meRes.card_holder || '');
      if (meRes.plans?.pro && meRes.plans?.business) {
        setPlanPrices({
          pro: {
            monthlyPrice: Number(meRes.plans.pro.monthlyPrice) || 20000,
            yearlyPrice: Number(meRes.plans.pro.yearlyPrice) || 199000,
          },
          business: {
            monthlyPrice: Number(meRes.plans.business.monthlyPrice) || 59000,
            yearlyPrice: Number(meRes.plans.business.yearlyPrice) || 590000,
          },
        });
      }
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

  // /b/<botId> — har bir ulangan botning o'z Telegram Mini Ilovasi (ochiq, tokensiz)
  const botMiniAppMatch = pathname.match(/^\/b\/([0-9a-f-]{36})(?:\/|$)/i);
  if (botMiniAppMatch) {
    return <BotMiniAppView botId={botMiniAppMatch[1]} />;
  }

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
      <div className="min-h-screen w-full relative overflow-hidden bg-[#F4F8FF] flex items-center justify-center">
        <AmbientGlassBackground />
        <Loader2 className="relative z-10 w-8 h-8 animate-spin text-[#0050CB]" />
      </div>
    );
  }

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

  const openDeploySheet = (mode: 'constructor' | 'file') => {
    setSelectedBot(null);
    setActiveTab('services');
    setAddSheetMode(mode);
    setAddSheetOpen(true);
  };

  return (
    <div className="min-h-screen w-full relative overflow-x-hidden bg-[#F4F8FF] text-[#191B24]">
      <AmbientGlassBackground />
      <Toast toast={toast} onClose={() => setToast(null)} />

      <AppHeader
        user={user}
        payments={payments}
        botRequests={botRequests}
        onLogoClick={() => {
          setSelectedBot(null);
          setActiveTab('home');
        }}
        onOpenAdmin={() => navigate('/admin')}
        onOpenPlans={() => {
          setSelectedBot(null);
          setActiveTab('plans');
        }}
      />

      <main className="relative z-10 w-full max-w-md mx-auto px-5 pt-2 pb-safe-nav flex flex-col gap-5">
        <div
          key={selectedBot && activeTab === 'services' ? `bot-${selectedBot.id}` : activeTab}
          className="mac-page-enter flex flex-col gap-5"
        >
        {selectedBot && activeTab === 'services' ? (
          <BotDetailScreen
            bot={selectedBot}
            user={user}
            isPreview={isPreview}
            onBack={() => setSelectedBot(null)}
            onBotUpdated={handleBotUpdated}
            onBotDeleted={handleBotDeleted}
            onToast={showToast}
          />
        ) : activeTab === 'home' ? (
          <HomeScreen
            user={user}
            bots={bots}
            onDeployClick={() => openDeploySheet('constructor')}
            onOpenPlans={() => setActiveTab('plans')}
            onOpenServices={() => setActiveTab('services')}
            onOpenBot={(bot) => {
              setActiveTab('services');
              setSelectedBot(bot);
            }}
          />
        ) : activeTab === 'services' ? (
          <BotsScreen
            user={user}
            bots={bots}
            botRequests={botRequests}
            loading={false}
            isPreview={isPreview}
            sheetOpen={addSheetOpen}
            sheetMode={addSheetMode}
            onOpenSheet={(mode) => {
              setAddSheetMode(mode);
              setAddSheetOpen(true);
            }}
            onCloseSheet={() => setAddSheetOpen(false)}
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
            cardHolder={cardHolder}
            planPrices={planPrices}
            isPreview={isPreview}
            onSheetOpenChange={setPaymentSheetOpen}
            onPaymentCreated={async () => {
              await loadAppData();
            }}
            onToast={showToast}
          />
        ) : (
          <ProfileScreen
            user={user}
            bots={bots}
            payments={payments}
            masterBotUsername={masterBotUsername}
            isPreview={isPreview}
            onOpenAdmin={() => navigate('/admin')}
            onOpenPlans={() => setActiveTab('plans')}
            onOpenServices={() => {
              setSelectedBot(null);
              setActiveTab('services');
            }}
            onOpenBot={(bot) => {
              setActiveTab('services');
              setSelectedBot(bot);
            }}
            onBotUpdated={handleBotUpdated}
            onRefresh={async () => {
              await loadAppData();
            }}
            onToast={showToast}
          />
        )}
        </div>
      </main>

      {!addSheetOpen && !paymentSheetOpen && (
        <FloatingNav
          activeTab={activeTab}
          onChange={(tab) => {
            setSelectedBot(null);
            setPaymentSheetOpen(false);
            setAddSheetOpen(false);
            setActiveTab(tab);
          }}
        />
      )}
    </div>
  );
}
