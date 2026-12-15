import { Download } from "lucide-react";
import { useState } from "react";
import { usePWAInstall } from "@/src/hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "compact" | "card";
}

export function PWAInstallButton({ variant = "compact" }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={
          variant === "card"
            ? "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F523E] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0B3F30] active:scale-[0.98] whitespace-nowrap shrink-0"
            : "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0F523E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] active:scale-[0.98] whitespace-nowrap shrink-0"
        }
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        <span>Install app</span>
      </button>
    );
  }

  if (isIOS && variant === "card") {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-[#111815] transition-colors hover:bg-zinc-50 active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Install on iPhone</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 backdrop-blur-xs sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
              <h2
                id="ios-install-title"
                className="text-base font-semibold text-[#111815]"
              >
                Add Kōrero Notes to Home Screen
              </h2>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-[#525E58]">
                <li>1. Tap the Share icon in the Safari toolbar.</li>
                <li>2. Scroll down and tap Add to Home Screen.</li>
                <li>3. Tap Add to launch Kōrero Notes standalone.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#0F523E] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0B3F30]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
