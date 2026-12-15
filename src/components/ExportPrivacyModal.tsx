import { ShieldAlert } from "lucide-react";

interface ExportPrivacyModalProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ExportPrivacyModal({
  open,
  title,
  description,
  confirmLabel,
  onCancel,
  onConfirm,
}: ExportPrivacyModalProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-privacy-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 backdrop-blur-xs sm:items-center"
    >
      <div className="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-6 shadow-xl">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-800">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>

        <h2
          id="export-privacy-title"
          className="mt-4 text-lg font-semibold text-[#111815]"
        >
          {title}
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-[#111815]">
          These files contain personal notes. Store them somewhere you trust.
        </p>

        {description && (
          <p className="mt-1.5 text-xs leading-relaxed text-[#525E58]">
            {description}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            onClick={onConfirm}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#0F523E] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0B3F30]"
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-[#525E58] transition-colors hover:text-[#111815]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
