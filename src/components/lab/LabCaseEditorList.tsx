import { Play, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { StoredBenchmarkCase } from "@/lib/types";

interface LabCaseEditorItemProps {
  item: StoredBenchmarkCase;
  index: number;
  isBusy: boolean;
  onUpdate: (
    id: string,
    patch: { referenceTranscript?: string; notes?: string }
  ) => void;
  onRunCase: (item: StoredBenchmarkCase) => void;
  onDeleteCase: (id: string) => void;
}

function LabCaseEditorItem({
  item,
  index,
  isBusy,
  onUpdate,
  onRunCase,
  onDeleteCase,
}: LabCaseEditorItemProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [referenceDraft, setReferenceDraft] = useState(
    item.referenceTranscript
  );
  const [notesDraft, setNotesDraft] = useState(item.notes);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    setReferenceDraft(item.referenceTranscript);
  }, [item.referenceTranscript]);

  useEffect(() => {
    setNotesDraft(item.notes);
  }, [item.notes]);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(item.audioBlob);
    setAudioUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [item.audioBlob]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const scheduleSave = (nextRef: string, nextNotes: string) => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      onUpdate(item.id, {
        referenceTranscript: nextRef,
        notes: nextNotes,
      });
    }, 250);
  };

  const flushSave = () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
      onUpdate(item.id, {
        referenceTranscript: referenceDraft,
        notes: notesDraft,
      });
    }
  };

  const sizeKb = Math.max(1, Math.round(item.sizeBytes / 1024));

  return (
    <article className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-[#111815]">
            {index + 1}. {item.filename}
          </h3>
          <p className="text-xs text-[#525E58]">
            {item.mimeType || "audio"} · {sizeKb} KB
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onRunCase(item)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#0F523E] px-3 py-2 text-xs font-semibold text-[#0F523E] hover:bg-[#ECF5F1] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Run 3 profiles
          </button>
          <button
            type="button"
            disabled={isBusy}
            aria-label={`Delete recording ${item.filename}`}
            onClick={() => onDeleteCase(item.id)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 text-[#525E58] hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {audioUrl && (
        <audio
          controls
          preload="metadata"
          src={audioUrl}
          className="h-10 w-full"
        />
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`ref-${item.id}`}
            className="block text-xs font-semibold text-[#111815]"
          >
            Reference transcript (human ground truth)
          </label>
          <textarea
            id={`ref-${item.id}`}
            rows={3}
            value={referenceDraft}
            onChange={(e) => {
              const next = e.target.value;
              setReferenceDraft(next);
              scheduleSave(next, notesDraft);
            }}
            onBlur={flushSave}
            placeholder="Type the exact spoken words including macrons and NZ spelling…"
            className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50/40 p-2.5 text-xs leading-relaxed text-[#111815] focus:border-[#0F523E] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`notes-${item.id}`}
            className="block text-xs font-semibold text-[#111815]"
          >
            Test notes
          </label>
          <textarea
            id={`notes-${item.id}`}
            rows={3}
            value={notesDraft}
            onChange={(e) => {
              const next = e.target.value;
              setNotesDraft(next);
              scheduleSave(referenceDraft, next);
            }}
            onBlur={flushSave}
            placeholder="e.g. Fast Kiwi accent, street noise, Māori place names…"
            className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50/40 p-2.5 text-xs leading-relaxed text-[#111815] focus:border-[#0F523E] focus:bg-white focus:outline-none"
          />
        </div>
      </div>
    </article>
  );
}

interface LabCaseEditorListProps {
  cases: StoredBenchmarkCase[];
  isBusy: boolean;
  onUpdate: (
    id: string,
    patch: { referenceTranscript?: string; notes?: string }
  ) => void;
  onRunCase: (item: StoredBenchmarkCase) => void;
  onDeleteCase: (id: string) => void;
}

export function LabCaseEditorList({
  cases,
  isBusy,
  onUpdate,
  onRunCase,
  onDeleteCase,
}: LabCaseEditorListProps) {
  if (cases.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-6 text-center">
        <p className="text-sm font-medium text-[#111815]">
          No benchmark recordings uploaded yet
        </p>
        <p className="mt-1 text-xs text-[#525E58]">
          Upload up to 10+ test clips (WebM, MP4, MP3, WAV, OGG), enter each
          reference transcript, and run all three profiles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {cases.map((item, idx) => (
        <LabCaseEditorItem
          key={item.id}
          item={item}
          index={idx}
          isBusy={isBusy}
          onUpdate={onUpdate}
          onRunCase={onRunCase}
          onDeleteCase={onDeleteCase}
        />
      ))}
    </div>
  );
}
