import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/src/hooks/useOnlineStatus";

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
    >
      <div className="mx-auto flex max-w-5xl items-center gap-2">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Offline — saved notes on this device remain available.</span>
      </div>
    </div>
  );
}
