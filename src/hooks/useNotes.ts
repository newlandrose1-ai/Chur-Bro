import { useEffect, useState } from "react";
import {
  subscribeToActiveNotes,
  subscribeToArchivedNotes,
  subscribeToCategoryCounts,
  subscribeToNote,
  subscribeToPendingQueueNotes,
  subscribeToSourceNotes,
} from "@/lib/db/notes";
import {
  getDefaultAppSettings,
  subscribeToAppSettings,
} from "@/lib/db/settings";
import type { AppSettings, Note } from "@/lib/types";

export function useNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    return subscribeToActiveNotes(
      (rows) => {
        setNotes(rows);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
  }, []);

  return { notes, isLoading };
}

export function useArchivedNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    return subscribeToArchivedNotes(
      (rows) => {
        setNotes(rows);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
  }, []);

  return { notes, isLoading };
}

export function usePendingQueueNotes() {
  const [notes, setNotes] = useState<Note[]>([]);

  useEffect(() => {
    return subscribeToPendingQueueNotes((rows) => {
      setNotes(rows);
    });
  }, []);

  return notes;
}

export function useCategoryCounts() {
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    return subscribeToCategoryCounts((map) => setCounts(map));
  }, []);

  return counts;
}

export function useNote(id: string | undefined) {
  const [note, setNote] = useState<Note | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setNote(undefined);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    return subscribeToNote(
      id,
      (row) => {
        setNote(row);
        setIsLoading(false);
      },
      () => {
        setNote(undefined);
        setIsLoading(false);
      }
    );
  }, [id]);

  return { note, isLoading };
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings>(() =>
    getDefaultAppSettings()
  );
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    return subscribeToAppSettings(
      (nextSettings) => {
        setSettings(nextSettings);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
  }, []);

  return { settings, isLoading };
}

export interface SourceNoteEntry {
  id: string;
  note: Note | undefined;
}

export function useSourceNotes(
  sourceNoteIds: string[] | undefined
): SourceNoteEntry[] {
  const [entries, setEntries] = useState<SourceNoteEntry[]>([]);
  const idsKey = sourceNoteIds?.join(",") ?? "";

  useEffect(() => {
    const ids = sourceNoteIds ?? [];
    if (ids.length === 0) {
      setEntries([]);
      return;
    }

    return subscribeToSourceNotes(
      ids,
      (resolved) => setEntries(resolved),
      () => setEntries(ids.map((id) => ({ id, note: undefined })))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  return entries;
}
