import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onClose: () => void;
}

export function Toast({ toast, onClose }: ToastProps) {
  if (!toast) return null;

  const isSuccess = toast.type === 'success';
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-32px)] max-w-md pointer-events-none">
      <div
        role="status"
        className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-2xl border shadow-[0_8px_24px_-4px_rgba(15,23,42,0.12)] ${
          isSuccess
            ? 'bg-white border-[#DCFCE7] text-[#15803D]'
            : 'bg-white border-[#FEE2E2] text-[#B91C1C]'
        }`}
      >
        {isSuccess ? (
          <CheckCircle2 className="w-5 h-5 shrink-0 text-[#16A34A]" />
        ) : (
          <AlertCircle className="w-5 h-5 shrink-0 text-[#DC2626]" />
        )}
        <span className="text-[13px] font-medium text-[#0F172A] flex-1 leading-snug">
          {toast.text}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Yopish"
          className="p-1 rounded-full text-[#64748B] hover:text-[#0F172A] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
