import { useEffect, useState } from "react";
import { updateAppSettings } from "@/lib/db/settings";
import { ArchivedNotesSection } from "@/src/components/ArchivedNotesSection";
import { BackupRestoreSection } from "@/src/components/BackupRestoreSection";
import { CategoryManager } from "@/src/components/CategoryManager";
import { ExportSection } from "@/src/components/ExportSection";
import { PWAInstallButton } from "@/src/components/PWAInstallButton";
import { StorageHealthSection } from "@/src/components/StorageHealthSection";
import { useDebouncedValue } from "@/src/hooks/useDebouncedValue";
import { useAppSettings, useNotes } from "@/src/hooks/useNotes";
import { usePWAInstall } from "@/src/hooks/usePWAInstall";

export function SettingsPage() {
  const { notes } = useNotes();
  const { settings, isLoading } = useAppSettings();
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();

  const [vocabText, setVocabText] = useState("");
  const [vocabDirty, setVocabDirty] = useState(false);
  const [vocabStatus, setVocabStatus] = useState<"idle" | "saved">("idle");

  useEffect(() => {
    if (!isLoading && !vocabDirty) {
      setVocabText(settings.customVocabulary.join("\n"));
    }
  }, [isLoading, settings.customVocabulary, vocabDirty]);

  const debouncedVocabText = useDebouncedValue(vocabText, 600);

  useEffect(() => {
    if (!vocabDirty) return;
    const terms = debouncedVocabText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 1000);

    let cancelled = false;
    void updateAppSettings({ customVocabulary: terms }).then(() => {
      if (cancelled) return;
      setVocabDirty(false);
      setVocabStatus("saved");
    });

    return () => {
      cancelled = true;
    };
  }, [debouncedVocabText, vocabDirty]);

  const handleToggleNzSpelling = () => {
    void updateAppSettings({ nzSpelling: !settings.nzSpelling });
  };

  const handleToggleRetainAudio = () => {
    void updateAppSettings({ retainAudio: !settings.retainAudio });
  };

  return (
    <section className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#111815]">
          Settings
        </h1>
        <p className="mt-1 text-xs text-[#525E58]">
          Saved on this device · No cloud sync
        </p>
      </div>

      <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200/80 bg-white">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#111815]">
              Install app
            </h2>
            <p className="mt-1 text-sm text-[#525E58]">
              {isInstalled
                ? "Installed — running in standalone mode on this device."
                : isIOS
                  ? "On iPhone or iPad, tap Share → Add to Home Screen in Safari."
                  : isInstallable
                    ? "Install Kōrero Notes on Android or desktop for quick access to the “New voice note” shortcut."
                    : "In Chrome or Edge, open your browser menu and select Install app or Add to Home screen."}
            </p>
          </div>
          <PWAInstallButton variant="card" />
        </div>

        <CategoryManager categories={settings.categories} />

        {/* Custom vocabulary editor */}
        <div className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#111815]">
                Custom vocabulary
              </h2>
              <p className="mt-1 text-sm text-[#525E58]">
                One term per line (Māori words, local places, names). Up to
                1,000 terms.
              </p>
            </div>
            {vocabDirty ? (
              <span className="text-xs font-medium text-[#525E58] shrink-0">
                Saving…
              </span>
            ) : (
              vocabStatus === "saved" && (
                <span className="text-xs font-medium text-[#0F523E] shrink-0">
                  Saved
                </span>
              )
            )}
          </div>
          <label htmlFor="custom-vocabulary-textarea" className="sr-only">
            Custom vocabulary terms, one per line
          </label>
          <textarea
            id="custom-vocabulary-textarea"
            rows={6}
            value={vocabText}
            onChange={(e) => {
              setVocabText(e.target.value);
              setVocabDirty(true);
              setVocabStatus("idle");
            }}
            placeholder={"Whangārei\nTaupō\nŌtautahi\nkia ora"}
            className="w-full rounded-2xl border border-zinc-200 bg-zinc-50/40 p-3.5 font-mono text-sm leading-relaxed text-[#111815] focus:border-[#0F523E] focus:bg-white focus:outline-none"
          />
        </div>

        {/* NZ spelling toggle */}
        <div className="flex items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-base font-semibold text-[#111815]">
              New Zealand English spelling
            </h2>
            <p className="mt-1 text-sm text-[#525E58]">
              Use NZ spelling (organise, colour, centre) and preserve Māori
              macrons when polishing.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.nzSpelling}
            aria-label="New Zealand English spelling"
            onClick={handleToggleNzSpelling}
            className={`relative inline-flex h-11 w-16 shrink-0 items-center rounded-full p-1 transition-colors ${
              settings.nzSpelling ? "bg-[#0F523E]" : "bg-zinc-300"
            }`}
          >
            <span
              className={`inline-block h-9 w-9 rounded-full bg-white shadow-xs transition-transform ${
                settings.nzSpelling ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Keep original audio toggle */}
        <div className="flex items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-base font-semibold text-[#111815]">
              Keep original audio
            </h2>
            <p className="mt-1 text-sm text-[#525E58]">
              Default off. Delete audio after polishing unless enabled.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.retainAudio}
            aria-label="Keep original audio"
            onClick={handleToggleRetainAudio}
            className={`relative inline-flex h-11 w-16 shrink-0 items-center rounded-full p-1 transition-colors ${
              settings.retainAudio ? "bg-[#0F523E]" : "bg-zinc-300"
            }`}
          >
            <span
              className={`inline-block h-9 w-9 rounded-full bg-white shadow-xs transition-transform ${
                settings.retainAudio ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <ArchivedNotesSection />

        <ExportSection />

        <BackupRestoreSection />

        <StorageHealthSection activeNoteCount={notes.length} />
      </div>
    </section>
  );
}
