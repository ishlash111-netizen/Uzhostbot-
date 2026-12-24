import { Bot, Gem, BookOpen, User } from 'lucide-react';
import type { AppTab } from '../types';
import { hapticLight } from '../lib/telegram';

interface FloatingNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Bot }> = [
  { id: 'bots', label: 'Botlar', icon: Bot },
  { id: 'plans', label: 'Tariflar', icon: Gem },
  { id: 'guide', label: 'Yordam', icon: BookOpen },
  { id: 'profile', label: 'Profil', icon: User },
];

export function FloatingNav({ activeTab, onChange }: FloatingNavProps) {
  return (
    <nav
      aria-label="Asosiy navigatsiya"
      className="fixed bottom-safe-offset left-1/2 -translate-x-1/2 z-50 inline-flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-[#E2E8F0] shadow-[0_10px_28px_-6px_rgba(15,23,42,0.12)]"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => {
              hapticLight();
              onChange(item.id);
            }}
            className={`inline-flex flex-col items-center justify-center min-w-[66px] h-12 px-2.5 rounded-full transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
              isActive
                ? 'bg-[#EEF0FF] text-[#2563EB]'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
            }`}
          >
            <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.3 : 1.9} />
            <span className={`text-[10px] leading-none mt-1 ${isActive ? 'font-bold' : 'font-medium'}`}>
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
