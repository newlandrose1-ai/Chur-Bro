import type { StoredBenchmarkCase } from "@/lib/types";
import {
  computeWordMetrics,
  countTranscriptWords,
  LAB_PROFILES,
  LAB_PROFILE_LABELS,
} from "@/lib/utils/benchmarkMetrics";

interface LabResultsTableProps {
  cases: StoredBenchmarkCase[];
}

export function LabResultsTable({ cases }: LabResultsTableProps) {
  if (cases.length === 0) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5">
      <div>
        <h2 className="text-base font-semibold text-[#111815]">
          Side-by-side results table
        </h2>
        <p className="mt-0.5 text-xs text-[#525E58]">
          Transcripts, word counts, edit distances, WER, and latency per
          recording.
        </p>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-200 text-[#525E58]">
              <th className="py-2.5 pr-4 font-semibold">Recording</th>
              {LAB_PROFILES.map((profile) => (
                <th key={profile} className="px-3 py-2.5 font-semibold">
                  {LAB_PROFILE_LABELS[profile]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 align-top">
            {cases.map((item, idx) => {
              const refWordCount = countTranscriptWords(
                item.referenceTranscript
              );

              return (
                <tr key={item.id}>
                  <td className="w-48 py-3 pr-4">
                    <p className="font-semibold text-[#111815] break-all">
                      {idx + 1}. {item.filename}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[#525E58]">
                      Ref words: {refWordCount}
                    </p>
                    {item.referenceTranscript.trim() ? (
                      <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-[#525E58]">
                        {item.referenceTranscript}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-[11px] italic text-amber-700">
                        Add reference transcript below to score WER.
                      </p>
                    )}
                  </td>

                  {LAB_PROFILES.map((profile) => {
                    const result = item.results[profile];
                    if (!result) {
                      return (
                        <td
                          key={profile}
                          className="px-3 py-3 text-[#525E58]"
                        >
                          Not run yet
                        </td>
                      );
                    }

                    if (result.errorMessage) {
                      return (
                        <td key={profile} className="px-3 py-3 text-red-700">
                          {result.errorMessage}
                        </td>
                      );
                    }

                    const metrics = computeWordMetrics(
                      item.referenceTranscript,
                      result.transcript
                    );

                    return (
                      <td key={profile} className="px-3 py-3">
                        <p className="whitespace-pre-wrap break-words leading-relaxed text-[#111815]">
                          {result.transcript}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-[#525E58]">
                          <span>Words: {metrics.hypothesisWordCount}</span>
                          <span>
                            Edit dist:{" "}
                            {metrics.hasReference ? metrics.editDistance : "—"}
                          </span>
                          <span>
                            WER:{" "}
                            {metrics.hasReference
                              ? `${(metrics.wordErrorRate * 100).toFixed(1)}%`
                              : "—"}
                          </span>
                          <span>{result.durationMs} ms</span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
