import { Home, Box, Layers, User } from 'lucide-react';
import type { AppTab } from '../types';
import { hapticLight } from '../lib/telegram';

interface FloatingNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Asosiy', icon: Home },
  { id: 'services', label: 'Xizmatlar', icon: Box },
  { id: 'plans', label: 'Tariflar', icon: Layers },
  { id: 'profile', label: 'Profil', icon: User },
];

export function FloatingNav({ activeTab, onChange }: FloatingNavProps) {
  return (
    <nav
      aria-label="Asosiy navigatsiya"
      className="fixed bottom-safe-offset left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-[366px] z-40 rounded-full liquid-glass-dock p-1.5 grid grid-cols-4 gap-1"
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
            className={`flex flex-col items-center justify-center py-2 px-1 rounded-full transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0050CB] ${
              isActive
                ? 'bg-[#0050CB] text-white liquid-glass-active-pill'
                : 'text-[#424656] hover:text-[#191B24]'
            }`}
          >
            <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.3 : 1.9} />
            <span className="text-[11px] font-medium leading-[14px] mt-0.5 tracking-[0.1px]">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
