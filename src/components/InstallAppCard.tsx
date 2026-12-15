import { Download, Share, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { usePWAInstall } from "@/src/hooks/usePWAInstall";

const DISMISSED_STORAGE_KEY = "korero-install-card-dismissed";

export function InstallAppCard() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DISMISSED_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  };

  return (
    <div
      role="region"
      aria-label="Install Kōrero Notes"
      className="relative rounded-2xl border border-[#0F523E]/20 bg-white p-4"
    >
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss install card"
        className="absolute top-2 right-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#525E58] transition-colors hover:text-[#111815]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      <div className="flex items-start gap-3 pr-9">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F2EE] text-[#0F523E]">
          <Smartphone className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-sm font-semibold text-[#111815]">
            Install Kōrero Notes
          </h2>
          {isInstallable ? (
            <>
              <p className="text-xs leading-relaxed text-[#525E58]">
                Add to your home screen for one-tap voice capture and offline
                access to your notes.
              </p>
              <button
                type="button"
                onClick={() => {
                  void install();
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] active:scale-[0.98]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Install app</span>
              </button>
            </>
          ) : (
            <p className="flex flex-wrap items-center gap-1 text-xs leading-relaxed text-[#525E58]">
              <span>On iPhone or iPad, tap</span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#111815]">
                <Share className="h-3.5 w-3.5 text-[#0F523E]" aria-hidden="true" />
                Share → Add to Home Screen
              </span>
              <span>in Safari.</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
