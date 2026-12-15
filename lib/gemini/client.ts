import { GoogleGenAI } from "@google/genai";
import { AppError } from "../errors/app-error.ts";

let sharedAi: GoogleGenAI | null = null;
let sharedAudioAi: GoogleGenAI | null = null;

function getApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new AppError(
      "INTERNAL",
      "AI service is not configured on the server.",
      503
    );
  }
  return apiKey;
}

export function getAiClient(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return sharedAi;
}

export function getAudioAiClient(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!sharedAudioAi) {
    // Audio transcription requires v1beta (SDK 3.0+ defaults to v1).
    sharedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return sharedAudioAi;
}
