import { useCallback, useEffect, useState } from "react";
import {
  type AudioCacheStats,
  getAudioCacheStats,
  runIntegrityCheck,
  subscribeToIntegrityReport,
} from "@/lib/db/storage";
import type { IntegrityReport } from "@/lib/types";

export const STORAGE_WARNING_THRESHOLD = 0.8;

export interface StorageQuotaState {
  usage?: number;
  quota?: number;
  ratio: number | null;
  isNearQuota: boolean;
}

export function useStorageHealth(noteCountDependency: number) {
  const [integrityReport, setIntegrityReport] = useState<
    IntegrityReport | undefined
  >(undefined);
  const [audioStats, setAudioStats] = useState<AudioCacheStats | null>(null);
  const [quotaState, setQuotaState] = useState<StorageQuotaState>({
    ratio: null,
    isNearQuota: false,
  });
  const [isCheckingIntegrity, setIsCheckingIntegrity] = useState(false);

  const refreshMetrics = useCallback(async () => {
    try {
      const stats = await getAudioCacheStats();
      setAudioStats(stats);
    } catch {
      setAudioStats(null);
    }

    if (
      typeof navigator !== "undefined" &&
      navigator.storage &&
      typeof navigator.storage.estimate === "function"
    ) {
      try {
        const estimate = await navigator.storage.estimate();
        const usage = estimate.usage;
        const quota = estimate.quota;
        const ratio =
          typeof usage === "number" &&
          typeof quota === "number" &&
          quota > 0
            ? usage / quota
            : null;
        setQuotaState({
          usage,
          quota,
          ratio,
          isNearQuota: ratio !== null && ratio >= STORAGE_WARNING_THRESHOLD,
        });
      } catch {
        setQuotaState({ ratio: null, isNearQuota: false });
      }
    }
  }, []);

  useEffect(() => {
    return subscribeToIntegrityReport((report) => {
      setIntegrityReport(report);
    });
  }, []);

  useEffect(() => {
    void refreshMetrics();
  }, [noteCountDependency, integrityReport?.checkedAt, refreshMetrics]);

  const triggerIntegrityCheck = useCallback(async () => {
    setIsCheckingIntegrity(true);
    try {
      const report = await runIntegrityCheck();
      setIntegrityReport(report);
      await refreshMetrics();
      return report;
    } finally {
      setIsCheckingIntegrity(false);
    }
  }, [refreshMetrics]);

  return {
    integrityReport,
    audioStats,
    quotaState,
    isCheckingIntegrity,
    triggerIntegrityCheck,
    refreshMetrics,
  };
}
