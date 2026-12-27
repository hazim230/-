import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm no-print">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          {danger && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C]">
              <AlertTriangle className="h-5 w-5" />
            </div>
          )}
          <div className="space-y-1.5">
            <h3 className="font-display text-lg font-bold text-[#14213D]">{title}</h3>
            <p className="text-sm leading-relaxed text-[#14213D]/70">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-[44px] rounded-xl bg-[#EFEAE2] px-5 text-sm font-semibold text-[#14213D] transition hover:bg-[#E5DEC9] cursor-pointer disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`min-h-[44px] rounded-xl px-5 text-sm font-semibold text-white transition cursor-pointer disabled:opacity-60 ${
              danger ? 'bg-[#B91C1C] hover:bg-[#991B1B]' : 'bg-[#14213D] hover:bg-[#1E2F54]'
            }`}
          >
            {loading ? 'جاري التنفيذ...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
