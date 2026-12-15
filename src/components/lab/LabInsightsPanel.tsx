import { Award, Check, Plus, Sparkles } from "lucide-react";
import type { LabProfile } from "@/lib/types";
import {
  LAB_PROFILES,
  LAB_PROFILE_LABELS,
  type LabAnalysisSummary,
} from "@/lib/utils/benchmarkMetrics";

interface LabInsightsPanelProps {
  analysis: LabAnalysisSummary;
  activeDefaultProfile: string | null;
  onRequestPromote: (profile: LabProfile) => void;
  onAddVocabTerm: (term: string) => void;
  onAddAllVocabTerms: (terms: string[]) => void;
  isPromoting: boolean;
}

function formatWerPercent(wer: number | null): string {
  if (wer === null) return "—";
  return `${(wer * 100).toFixed(1)}%`;
}

export function LabInsightsPanel({
  analysis,
  activeDefaultProfile,
  onRequestPromote,
  onAddVocabTerm,
  onAddAllVocabTerms,
  isPromoting,
}: LabInsightsPanelProps) {
  const {
    profileSummaries,
    recommendedProfile,
    topCorrectedWords,
    suggestedVocabulary,
  } = analysis;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#111815]">
              Profile accuracy comparison
            </h2>
            <p className="mt-0.5 text-xs text-[#525E58]">
              Average Word Error Rate (WER) across recordings with a reference
              transcript. Lower is better.
            </p>
          </div>
          {activeDefaultProfile && (
            <span className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-xs text-[#111815]">
              Default: {activeDefaultProfile}
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {LAB_PROFILES.map((profile) => {
            const summary = profileSummaries[profile];
            const isRecommended = recommendedProfile === profile;
            const isDefault = activeDefaultProfile === profile;

            return (
              <div
                key={profile}
                className={`flex flex-col justify-between rounded-xl border p-3.5 ${
                  isRecommended
                    ? "border-[#0F523E] bg-[#ECF5F1]/60"
                    : "border-zinc-200 bg-zinc-50/50"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#111815]">
                      {LAB_PROFILE_LABELS[profile]}
                    </span>
                    {isRecommended && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#0F523E] px-2 py-0.5 text-[11px] font-semibold text-white">
                        <Award className="h-3 w-3" aria-hidden="true" />
                        Lowest WER
                      </span>
                    )}
                  </div>

                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#111815]">
                    {formatWerPercent(summary.averageWer)}
                  </p>

                  <dl className="mt-2 space-y-1 text-xs text-[#525E58]">
                    <div className="flex justify-between gap-2">
                      <dt>Evaluated cases</dt>
                      <dd className="font-mono tabular-nums text-[#111815]">
                        {summary.evaluatedCount} / {summary.runCount} runs
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>Total edit distance</dt>
                      <dd className="font-mono tabular-nums text-[#111815]">
                        {summary.totalEditDistance} words
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt>Avg latency</dt>
                      <dd className="font-mono tabular-nums text-[#111815]">
                        {summary.averageDurationMs !== null
                          ? `${summary.averageDurationMs} ms`
                          : "—"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <button
                  type="button"
                  disabled={isDefault || isPromoting}
                  onClick={() => onRequestPromote(profile)}
                  className={`mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    isDefault
                      ? "border border-zinc-200 bg-white text-[#525E58] cursor-default"
                      : isRecommended
                        ? "bg-[#0F523E] text-white hover:bg-[#0B3F30]"
                        : "border border-zinc-300 bg-white text-[#111815] hover:bg-zinc-100"
                  }`}
                >
                  {isDefault ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Active default
                    </>
                  ) : (
                    "Promote to default"
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5">
          <h2 className="text-base font-semibold text-[#111815]">
            Top 5 corrected words
          </h2>
          <p className="mt-0.5 text-xs text-[#525E58]">
            Most frequently missed or substituted reference words across all
            evaluated runs.
          </p>

          {topCorrectedWords.length === 0 ? (
            <p className="mt-4 text-sm text-[#525E58]">
              Run benchmarks with reference transcripts to identify frequent
              corrections.
            </p>
          ) : (
            <ol className="mt-3 divide-y divide-zinc-100">
              {topCorrectedWords.map((item, idx) => (
                <li
                  key={item.normalized}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-[#525E58] mr-2">
                      {idx + 1}.
                    </span>
                    <span className="font-medium text-[#111815]">
                      {item.word}
                    </span>
                    {item.heardVariants.length > 0 && (
                      <p className="mt-0.5 truncate text-xs text-[#525E58]">
                        Heard as: {item.heardVariants.join(", ")}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-medium text-[#111815]">
                    {item.count}×
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-1.5 text-base font-semibold text-[#111815]">
                <Sparkles
                  className="h-4 w-4 text-[#0F523E]"
                  aria-hidden="true"
                />
                Suggested custom vocabulary
              </h2>
              <p className="mt-0.5 text-xs text-[#525E58]">
                Frequent misses not yet in your device custom vocabulary.
              </p>
            </div>
            {suggestedVocabulary.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  onAddAllVocabTerms(suggestedVocabulary.map((s) => s.term))
                }
                className="min-h-[44px] shrink-0 rounded-xl border border-[#0F523E] px-3 py-1.5 text-xs font-semibold text-[#0F523E] hover:bg-[#ECF5F1]"
              >
                Add all
              </button>
            )}
          </div>

          {suggestedVocabulary.length === 0 ? (
            <p className="mt-4 text-sm text-[#525E58]">
              No new vocabulary suggestions yet.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {suggestedVocabulary.map((entry) => (
                <button
                  key={entry.term}
                  type="button"
                  onClick={() => onAddVocabTerm(entry.term)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-[#111815] transition-colors hover:border-[#0F523E] hover:bg-[#ECF5F1]"
                >
                  <Plus
                    className="h-3.5 w-3.5 text-[#0F523E]"
                    aria-hidden="true"
                  />
                  <span>{entry.term}</span>
                  <span className="font-mono text-[11px] text-[#525E58]">
                    ({entry.correctionCount})
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
