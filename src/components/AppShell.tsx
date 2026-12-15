import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BottomNav } from "./BottomNav";
import { OfflineIndicator } from "./OfflineIndicator";
import { PendingQueueBanner } from "./PendingQueueBanner";
import { PWAInstallButton } from "./PWAInstallButton";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#F7F8F7] text-[#111815]">
      <header className="safe-top sticky top-0 z-30 border-b border-zinc-200/80 bg-[#F7F8F7]/90 backdrop-blur-md">
        <div className="mx-auto flex h-[52px] max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            to="/"
            className="text-lg font-bold tracking-tight text-[#111815] whitespace-nowrap shrink-0"
          >
            Kōrero Notes
          </Link>
          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton variant="compact" />
          </div>
        </div>
        <OfflineIndicator />
        <PendingQueueBanner />
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-28 sm:px-6">
        {children}
      </main>

      <BottomNav />
    </div>
  );
}
