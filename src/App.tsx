import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { purgeExpiredDeletedNotes } from "@/lib/db/notes";
import { getAppSettings } from "@/lib/db/settings";
import { runDailyIntegrityCheckIfDue } from "@/lib/db/storage";
import { AppShell } from "@/src/components/AppShell";
import { ToastProvider, useToast } from "@/src/components/ToastProvider";
import { NotesListPage } from "@/src/pages/NotesListPage";
import { RecordPage } from "@/src/pages/RecordPage";
import { processOfflineRetryQueue } from "@/src/utils/offlineQueue";
import { registerServiceWorker } from "@/src/utils/swRegistration";

const NoteDetailPage = lazy(() =>
  import("@/src/pages/NoteDetailPage").then((mod) => ({
    default: mod.NoteDetailPage,
  }))
);

const SettingsPage = lazy(() =>
  import("@/src/pages/SettingsPage").then((mod) => ({
    default: mod.SettingsPage,
  }))
);

const IS_LAB_ENABLED = import.meta.env.NEXT_PUBLIC_ENABLE_LAB === "true";

const LabPage = lazy(() =>
  import("@/src/pages/LabPage").then((mod) => ({
    default: mod.LabPage,
  }))
);

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-zinc-200/80 bg-white p-6 text-sm text-[#525E58]">
      Loading…
    </div>
  );
}

function RuntimeLifecycle() {
  const { showToast } = useToast();

  useEffect(() => {
    void getAppSettings();
    void purgeExpiredDeletedNotes();
    void runDailyIntegrityCheckIfDue().then(({ ran, report }) => {
      if (ran && report.orphanedAudioCount > 0) {
        showToast({
          message: `Storage check found ${report.orphanedAudioCount} orphaned audio ${
            report.orphanedAudioCount === 1 ? "clip" : "clips"
          }. Review in Settings.`,
        });
      }
    });
  }, [showToast]);

  useEffect(() => {
    return registerServiceWorker((applyUpdate) => {
      showToast({
        message: "A new version of Kōrero Notes is ready.",
        actionLabel: "Reload to update",
        onAction: applyUpdate,
        durationMs: 0,
      });
    });
  }, [showToast]);

  useEffect(() => {
    const runQueue = (ignoreSchedule: boolean) => {
      void processOfflineRetryQueue({ ignoreSchedule }).then((count) => {
        if (count > 0) {
          showToast({
            message:
              count === 1
                ? "Queued note transcribed and saved."
                : `${count} queued notes transcribed and saved.`,
          });
        }
      });
    };

    const handleOnline = () => {
      runQueue(true);
    };

    if (typeof navigator !== "undefined" && navigator.onLine) {
      runQueue(false);
    }

    window.addEventListener("online", handleOnline);
    const intervalId = window.setInterval(() => {
      if (typeof navigator !== "undefined" && navigator.onLine) {
        runQueue(false);
      }
    }, 20_000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.clearInterval(intervalId);
    };
  }, [showToast]);

  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <RuntimeLifecycle />
        <AppShell>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<NotesListPage />} />
              <Route path="/record" element={<RecordPage />} />
              <Route path="/note/:id" element={<NoteDetailPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              {IS_LAB_ENABLED && <Route path="/lab" element={<LabPage />} />}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AppShell>
      </ToastProvider>
    </BrowserRouter>
  );
}
