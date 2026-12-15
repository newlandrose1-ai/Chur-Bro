import fs from "node:fs/promises";
import path from "node:path";
import type { LabProfile } from "../types.ts";

export function isLabEnabledOnServer(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_LAB === "true";
}

export async function updateDefaultLanguageProfile(
  profile: LabProfile
): Promise<{ envValue: string; persistedToEnvFile: boolean }> {
  const envValue = profile;
  process.env.GEMINI_LANGUAGE_CODES = envValue;

  const envPath = path.resolve(process.cwd(), ".env");
  try {
    let existing = "";
    try {
      existing = await fs.readFile(envPath, "utf8");
    } catch {
      existing = "";
    }

    const lineValue = `GEMINI_LANGUAGE_CODES="${envValue}"`;
    const linePattern = /^GEMINI_LANGUAGE_CODES=.*$/m;

    const updatedContent = linePattern.test(existing)
      ? existing.replace(linePattern, lineValue)
      : existing.length > 0 && !existing.endsWith("\n")
        ? `${existing}\n${lineValue}\n`
        : `${existing}${lineValue}\n`;

    await fs.writeFile(envPath, updatedContent, "utf8");
    return { envValue, persistedToEnvFile: true };
  } catch {
    return { envValue, persistedToEnvFile: false };
  }
}
