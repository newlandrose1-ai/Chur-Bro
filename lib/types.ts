export type NoteStatus = "draft" | "transcribed" | "polished" | "failed";

export type DefaultCategory =
  | "Work"
  | "Personal"
  | "Ideas"
  | "Home"
  | "Health"
  | "Admin";

export type NoteSortOption = "newest" | "oldest" | "category" | "title";

export interface Note {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  category: string;
  tags: string[];
  rawTranscript: string;
  summary?: string;
  markdown: string;
  status: NoteStatus;
  audioBlob?: Blob;
  errorMessage?: string;
  archivedAt?: string;
  deletedAt?: string;
  sourceNoteIds?: string[];
  retryCount?: number;
  retryAt?: string;
  idempotencyKey?: string;
}

export interface MergeNoteInput {
  id: string;
  title: string;
  createdAt: string;
  category: string;
  tags: string[];
  markdown: string;
  rawTranscript?: string;
}

export interface MergeRequest {
  notes: MergeNoteInput[];
  instruction?: string;
  includeRawTranscript?: boolean;
  categories?: string[];
  isIntermediateBatch?: boolean;
}

export interface MergeResponse {
  title: string;
  category: string;
  tags: string[];
  summary: string;
  markdown: string;
  sourceNoteIds: string[];
}

export interface AppSettings {
  categories: string[];
  customVocabulary: string[];
  nzSpelling: boolean;
  retainAudio: boolean;
}

export interface SettingRecord {
  key: "app";
  value: AppSettings;
}

export type LabProfile = "en-AU" | "en-GB" | "auto";

export interface BenchmarkCase {
  id: string;
  audioBlob: Blob;
  referenceTranscript: string;
  notes: string;
}

export interface BenchmarkResult {
  profile: LabProfile;
  transcript: string;
  wordErrorRate: number;
  durationMs: number;
}

export interface StoredBenchmarkResult extends BenchmarkResult {
  wordCount: number;
  editDistance: number;
  runAt: string;
  detectedLanguage?: string;
  errorMessage?: string;
}

export interface StoredBenchmarkCase extends BenchmarkCase {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  results: Partial<Record<LabProfile, StoredBenchmarkResult>>;
}

export interface IntegrityReport {
  checkedAt: string;
  totalNotes: number;
  activeNotes: number;
  archivedNotes: number;
  deletedNotes: number;
  failedDrafts: number;
  notesWithAudio: number;
  totalAudioBytes: number;
  orphanedAudioCount: number;
  orphanedAudioBytes: number;
}

export interface StorageMetaRecord {
  key: "integrity";
  value: IntegrityReport;
}

