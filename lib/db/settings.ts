import { liveQuery } from "dexie";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CUSTOM_VOCABULARY,
} from "../categories";
import type { AppSettings } from "../types";
import { db } from "./database";

const LEGACY_RETAIN_AUDIO_KEY = "korero-retain-audio";

export function getDefaultAppSettings(): AppSettings {
  let legacyRetain = false;
  try {
    if (typeof window !== "undefined") {
      legacyRetain =
        window.localStorage.getItem(LEGACY_RETAIN_AUDIO_KEY) === "true";
    }
  } catch {
    legacyRetain = false;
  }

  return {
    categories: [...DEFAULT_CATEGORIES],
    customVocabulary: [...DEFAULT_CUSTOM_VOCABULARY],
    nzSpelling: true,
    retainAudio: legacyRetain,
  };
}

export function normalizeAppSettings(
  raw: Partial<AppSettings> | undefined
): AppSettings {
  const defaults = getDefaultAppSettings();
  if (!raw) {
    return defaults;
  }

  const categories =
    Array.isArray(raw.categories) && raw.categories.length > 0
      ? raw.categories
          .map((item) => item.trim())
          .filter(Boolean)
          .filter(
            (item, idx, arr) =>
              arr.findIndex((c) => c.toLowerCase() === item.toLowerCase()) ===
              idx
          )
      : defaults.categories;

  const customVocabulary = Array.isArray(raw.customVocabulary)
    ? raw.customVocabulary
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 1000)
    : defaults.customVocabulary;

  return {
    categories: categories.length > 0 ? categories : defaults.categories,
    customVocabulary,
    nzSpelling:
      typeof raw.nzSpelling === "boolean" ? raw.nzSpelling : defaults.nzSpelling,
    retainAudio:
      typeof raw.retainAudio === "boolean"
        ? raw.retainAudio
        : defaults.retainAudio,
  };
}

export async function getAppSettings(): Promise<AppSettings> {
  const record = await db.settings.get("app");
  if (!record) {
    const defaults = getDefaultAppSettings();
    await db.settings.put({ key: "app", value: defaults });
    return defaults;
  }
  return normalizeAppSettings(record.value);
}

export async function updateAppSettings(
  patch: Partial<AppSettings>
): Promise<AppSettings> {
  return db.transaction("rw", db.settings, async () => {
    const existing = await db.settings.get("app");
    const current = normalizeAppSettings(existing?.value);
    const next = normalizeAppSettings({ ...current, ...patch });
    await db.settings.put({ key: "app", value: next });
    return next;
  });
}

export async function addCategory(name: string): Promise<AppSettings> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Category name cannot be empty.");
  }
  if (trimmed.length > 32) {
    throw new Error("Category name must be 32 characters or fewer.");
  }

  return db.transaction("rw", db.settings, async () => {
    const current = await getAppSettings();
    const exists = current.categories.some(
      (cat) => cat.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      throw new Error(`Category "${trimmed}" already exists.`);
    }
    const next = normalizeAppSettings({
      ...current,
      categories: [...current.categories, trimmed],
    });
    await db.settings.put({ key: "app", value: next });
    return next;
  });
}

export async function renameCategory(
  oldName: string,
  newName: string
): Promise<AppSettings> {
  const trimmed = newName.trim();
  if (!trimmed) {
    throw new Error("Category name cannot be empty.");
  }
  if (trimmed.length > 32) {
    throw new Error("Category name must be 32 characters or fewer.");
  }

  return db.transaction("rw", db.notes, db.settings, async () => {
    const current = await getAppSettings();
    const conflict = current.categories.some(
      (cat) => cat !== oldName && cat.toLowerCase() === trimmed.toLowerCase()
    );
    if (conflict) {
      throw new Error(`Category "${trimmed}" already exists.`);
    }

    const updatedCategories = current.categories.map((cat) =>
      cat === oldName ? trimmed : cat
    );
    const next = normalizeAppSettings({
      ...current,
      categories: updatedCategories,
    });

    await db.settings.put({ key: "app", value: next });

    const now = new Date().toISOString();
    const matchingNotes = await db.notes
      .where("category")
      .equals(oldName)
      .toArray();

    if (matchingNotes.length > 0) {
      await db.notes.bulkPut(
        matchingNotes.map((note) => ({
          ...note,
          category: trimmed,
          updatedAt: now,
        }))
      );
    }

    return next;
  });
}

export async function reorderCategories(
  categories: string[]
): Promise<AppSettings> {
  return updateAppSettings({ categories });
}

export async function deleteCategoryIfEmpty(
  categoryName: string
): Promise<AppSettings> {
  return db.transaction("rw", db.notes, db.settings, async () => {
    const current = await getAppSettings();
    if (current.categories.length <= 1) {
      throw new Error("At least one category must remain.");
    }

    const notesUsingCategory = await db.notes
      .where("category")
      .equals(categoryName)
      .filter((note) => !note.deletedAt)
      .count();

    if (notesUsingCategory > 0) {
      throw new Error(
        `Cannot delete "${categoryName}" while ${notesUsingCategory} ${
          notesUsingCategory === 1 ? "note uses" : "notes use"
        } it. Move those notes to another category first.`
      );
    }

    const next = normalizeAppSettings({
      ...current,
      categories: current.categories.filter((cat) => cat !== categoryName),
    });
    await db.settings.put({ key: "app", value: next });
    return next;
  });
}

export async function moveNotesAndDeleteCategory(
  fromCategory: string,
  toCategory: string
): Promise<AppSettings> {
  if (fromCategory === toCategory) {
    throw new Error("Choose a different destination category.");
  }

  return db.transaction("rw", db.notes, db.settings, async () => {
    const current = await getAppSettings();
    if (!current.categories.includes(toCategory)) {
      throw new Error("Destination category does not exist.");
    }
    if (current.categories.length <= 1) {
      throw new Error("At least one category must remain.");
    }

    const now = new Date().toISOString();
    const notesToMove = await db.notes
      .where("category")
      .equals(fromCategory)
      .toArray();

    if (notesToMove.length > 0) {
      await db.notes.bulkPut(
        notesToMove.map((note) => ({
          ...note,
          category: toCategory,
          updatedAt: now,
        }))
      );
    }

    const next = normalizeAppSettings({
      ...current,
      categories: current.categories.filter((cat) => cat !== fromCategory),
    });
    await db.settings.put({ key: "app", value: next });
    return next;
  });
}

export function subscribeToAppSettings(
  onNext: (settings: AppSettings) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(() => db.settings.get("app")).subscribe({
    next: (record) => onNext(normalizeAppSettings(record?.value)),
    error: onError,
  });

  return () => subscription.unsubscribe();
}
