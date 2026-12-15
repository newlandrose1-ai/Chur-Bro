import type { LabProfile, StoredBenchmarkCase } from "../types";

export const LAB_PROFILES: readonly LabProfile[] = [
  "en-AU",
  "en-GB",
  "auto",
] as const;

export const LAB_PROFILE_LABELS: Record<LabProfile, string> = {
  "en-AU": "en-AU (NZ proxy)",
  "en-GB": "en-GB",
  auto: "Auto-detect",
};

const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "but",
  "by",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "his",
  "i",
  "if",
  "in",
  "is",
  "it",
  "its",
  "me",
  "my",
  "no",
  "not",
  "of",
  "on",
  "one",
  "or",
  "our",
  "out",
  "she",
  "so",
  "that",
  "the",
  "their",
  "them",
  "they",
  "this",
  "to",
  "up",
  "us",
  "was",
  "we",
  "were",
  "with",
  "you",
  "your",
]);

interface TokenPair {
  normalized: string;
  display: string;
}

function tokenizeForComparison(text: string): TokenPair[] {
  const normalizedText = text.normalize("NFC").replace(/[—–]/g, " ");
  const rawParts = normalizedText.split(/\s+/);
  const tokens: TokenPair[] = [];

  for (const part of rawParts) {
    const cleanedDisplay = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!cleanedDisplay) {
      continue;
    }
    const normalized = cleanedDisplay.toLowerCase();
    tokens.push({
      normalized,
      display: cleanedDisplay,
    });
  }

  return tokens;
}

export function countTranscriptWords(text: string): number {
  return tokenizeForComparison(text).length;
}

export interface WordCorrectionPair {
  expectedDisplay: string;
  expectedNormalized: string;
  heardAs: string | null;
}

export interface WordComparisonMetrics {
  referenceWordCount: number;
  hypothesisWordCount: number;
  editDistance: number;
  wordErrorRate: number;
  hasReference: boolean;
  corrections: WordCorrectionPair[];
}

export function computeWordMetrics(
  referenceTranscript: string,
  hypothesisTranscript: string
): WordComparisonMetrics {
  const refTokens = tokenizeForComparison(referenceTranscript);
  const hypTokens = tokenizeForComparison(hypothesisTranscript);

  const m = refTokens.length;
  const n = hypTokens.length;

  if (m === 0) {
    return {
      referenceWordCount: 0,
      hypothesisWordCount: n,
      editDistance: n,
      wordErrorRate: n === 0 ? 0 : 1,
      hasReference: false,
      corrections: [],
    };
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i += 1) {
    dp[i][0] = i;
  }
  for (let j = 0; j <= n; j += 1) {
    dp[0][j] = j;
  }

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      if (refTokens[i - 1].normalized === hypTokens[j - 1].normalized) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        const subCost = dp[i - 1][j - 1] + 1;
        const delCost = dp[i - 1][j] + 1;
        const insCost = dp[i][j - 1] + 1;
        dp[i][j] = Math.min(subCost, delCost, insCost);
      }
    }
  }

  const corrections: WordCorrectionPair[] = [];
  let i = m;
  let j = n;

  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      refTokens[i - 1].normalized === hypTokens[j - 1].normalized
    ) {
      i -= 1;
      j -= 1;
      continue;
    }

    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      corrections.push({
        expectedDisplay: refTokens[i - 1].display,
        expectedNormalized: refTokens[i - 1].normalized,
        heardAs: hypTokens[j - 1].display,
      });
      i -= 1;
      j -= 1;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      corrections.push({
        expectedDisplay: refTokens[i - 1].display,
        expectedNormalized: refTokens[i - 1].normalized,
        heardAs: null,
      });
      i -= 1;
    } else {
      j -= 1;
    }
  }

  corrections.reverse();
  const editDistance = dp[m][n];
  const wordErrorRate = Number((editDistance / m).toFixed(4));

  return {
    referenceWordCount: m,
    hypothesisWordCount: n,
    editDistance,
    wordErrorRate,
    hasReference: true,
    corrections,
  };
}

export interface CorrectedWordStat {
  word: string;
  normalized: string;
  count: number;
  heardVariants: string[];
}

export interface ProfileAggregateSummary {
  profile: LabProfile;
  runCount: number;
  evaluatedCount: number;
  averageWer: number | null;
  totalEditDistance: number;
  averageDurationMs: number | null;
}

export interface LabAnalysisSummary {
  profileSummaries: Record<LabProfile, ProfileAggregateSummary>;
  recommendedProfile: LabProfile | null;
  topCorrectedWords: CorrectedWordStat[];
  suggestedVocabulary: Array<{
    term: string;
    correctionCount: number;
  }>;
}

function pickPreferredDisplay(counts: Map<string, number>): string {
  let bestWord = "";
  let bestCount = -1;
  for (const [display, count] of counts.entries()) {
    const hasUpperOrMacron = /[A-ZĀĒĪŌŪāēīōū]/.test(display);
    const bestHasUpperOrMacron = /[A-ZĀĒĪŌŪāēīōū]/.test(bestWord);
    if (
      count > bestCount ||
      (count === bestCount && hasUpperOrMacron && !bestHasUpperOrMacron)
    ) {
      bestWord = display;
      bestCount = count;
    }
  }
  return bestWord;
}

export function analyzeBenchmarkSuite(
  cases: StoredBenchmarkCase[],
  existingCustomVocabulary: string[]
): LabAnalysisSummary {
  const existingVocabNormalized = new Set(
    existingCustomVocabulary.map((term) => term.normalize("NFC").trim().toLowerCase())
  );

  const correctionBuckets = new Map<
    string,
    {
      count: number;
      displayCounts: Map<string, number>;
      heardVariants: Set<string>;
    }
  >();

  const profileSummaries = {} as Record<LabProfile, ProfileAggregateSummary>;

  for (const profile of LAB_PROFILES) {
    let runCount = 0;
    let evaluatedCount = 0;
    let werSum = 0;
    let totalEditDistance = 0;
    let durationSum = 0;

    for (const item of cases) {
      const result = item.results[profile];
      if (!result || result.errorMessage) {
        continue;
      }

      runCount += 1;
      durationSum += result.durationMs;

      if (!item.referenceTranscript.trim()) {
        continue;
      }

      const metrics = computeWordMetrics(
        item.referenceTranscript,
        result.transcript
      );

      if (!metrics.hasReference) {
        continue;
      }

      evaluatedCount += 1;
      werSum += metrics.wordErrorRate;
      totalEditDistance += metrics.editDistance;

      for (const correction of metrics.corrections) {
        let bucket = correctionBuckets.get(correction.expectedNormalized);
        if (!bucket) {
          bucket = {
            count: 0,
            displayCounts: new Map<string, number>(),
            heardVariants: new Set<string>(),
          };
          correctionBuckets.set(correction.expectedNormalized, bucket);
        }
        bucket.count += 1;
        bucket.displayCounts.set(
          correction.expectedDisplay,
          (bucket.displayCounts.get(correction.expectedDisplay) ?? 0) + 1
        );
        if (correction.heardAs) {
          bucket.heardVariants.add(correction.heardAs);
        }
      }
    }

    profileSummaries[profile] = {
      profile,
      runCount,
      evaluatedCount,
      averageWer:
        evaluatedCount > 0 ? Number((werSum / evaluatedCount).toFixed(4)) : null,
      totalEditDistance,
      averageDurationMs:
        runCount > 0 ? Math.round(durationSum / runCount) : null,
    };
  }

  let recommendedProfile: LabProfile | null = null;
  let bestSummary: ProfileAggregateSummary | null = null;

  for (const profile of LAB_PROFILES) {
    const summary = profileSummaries[profile];
    if (summary.averageWer === null || summary.evaluatedCount === 0) {
      continue;
    }
    if (!bestSummary || bestSummary.averageWer === null) {
      bestSummary = summary;
      recommendedProfile = profile;
      continue;
    }

    if (
      summary.averageWer < bestSummary.averageWer ||
      (summary.averageWer === bestSummary.averageWer &&
        summary.totalEditDistance < bestSummary.totalEditDistance) ||
      (summary.averageWer === bestSummary.averageWer &&
        summary.totalEditDistance === bestSummary.totalEditDistance &&
        (summary.averageDurationMs ?? Infinity) <
          (bestSummary.averageDurationMs ?? Infinity))
    ) {
      bestSummary = summary;
      recommendedProfile = profile;
    }
  }

  const allSortedCorrections: CorrectedWordStat[] = Array.from(
    correctionBuckets.entries()
  )
    .map(([normalized, bucket]) => ({
      word: pickPreferredDisplay(bucket.displayCounts) || normalized,
      normalized,
      count: bucket.count,
      heardVariants: Array.from(bucket.heardVariants).slice(0, 3),
    }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));

  const topCorrectedWords = allSortedCorrections.slice(0, 5);

  const suggestedVocabulary: Array<{ term: string; correctionCount: number }> =
    [];
  for (const stat of allSortedCorrections) {
    if (suggestedVocabulary.length >= 5) {
      break;
    }
    if (
      stat.normalized.length < 2 ||
      STOPWORDS.has(stat.normalized) ||
      existingVocabNormalized.has(stat.normalized) ||
      /^\d+$/.test(stat.normalized)
    ) {
      continue;
    }
    suggestedVocabulary.push({
      term: stat.word,
      correctionCount: stat.count,
    });
  }

  return {
    profileSummaries,
    recommendedProfile,
    topCorrectedWords,
    suggestedVocabulary,
  };
}
