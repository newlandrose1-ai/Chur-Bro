import type { Note } from "../types.ts";
import { slugifyAscii } from "./slug.ts";

export function yamlString(value: string): string {
  return JSON.stringify(value);
}

function pad2(num: number): string {
  return String(num).padStart(2, "0");
}

export function formatLocalIsoWithOffset(isoInput: string): string {
  const parsed = new Date(isoInput);
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());

  // getTimezoneOffset returns minutes behind UTC (e.g. -780 for UTC+13).
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad2(Math.floor(absOffset / 60));
  const offsetMins = pad2(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMins}`;
}

export function formatLocalDatePrefix(isoInput: string): string {
  const parsed = new Date(isoInput);
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

export function formatNoteFilename(
  note: Pick<Note, "createdAt" | "title">
): string {
  const datePrefix = formatLocalDatePrefix(note.createdAt);
  const slug = slugifyAscii(note.title || "note");
  return `${datePrefix}-${slug}.md`;
}

export function extractSummary(
  note: Pick<Note, "summary" | "markdown" | "rawTranscript">
): string {
  if (note.summary && note.summary.trim().length > 0) {
    return note.summary.trim();
  }
  const firstLine = note.markdown
    .split("\n")
    .map((line) => line.replace(/^#{1,6}\s+/, "").trim())
    .find(Boolean);
  if (firstLine) {
    return firstLine;
  }
  const fallback = note.rawTranscript.trim().split(/[.!?]\s+/)[0]?.trim();
  return fallback || "Voice note.";
}

export function noteToMarkdown(note: Note, includeRaw = false): string {
  const title = (note.title || "Untitled note").trim();
  const category = (note.category || "Personal").trim();
  const created = formatLocalIsoWithOffset(note.createdAt);
  const updated = formatLocalIsoWithOffset(note.updatedAt || note.createdAt);
  const normalizedTags = note.tags
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);

  const tagsBlock =
    normalizedTags.length > 0
      ? `tags:\n${normalizedTags.map((tag) => `  - ${yamlString(tag)}`).join("\n")}`
      : "tags: []";

  const summary = extractSummary(note);
  const body = note.markdown.trim() || "(No polished notes yet.)";
  const rawSection =
    includeRaw && note.rawTranscript.trim().length > 0
      ? `\n## Raw transcript\n\n${note.rawTranscript.trim()}\n`
      : "";

  return `---
title: ${yamlString(title)}
created: ${yamlString(created)}
updated: ${yamlString(updated)}
category: ${yamlString(category)}
tags:
${tagsBlock}
source: "voice"
language: "en-NZ"
---

## Summary

${summary}

## Notes

${body}
${rawSection}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
