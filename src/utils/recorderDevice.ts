export type RecorderErrorKind =
  | "permission-denied"
  | "no-microphone"
  | "mic-busy"
  | "unsupported"
  | "storage-full"
  | "generic";

export interface RecorderErrorDetail {
  kind: RecorderErrorKind;
  title: string;
  message: string;
}

export function isRecordingSupported(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  return (
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}

export function resolveRecorderMimeType(): string {
  if (typeof MediaRecorder === "undefined") {
    return "audio/webm";
  }
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
    return "audio/webm;codecs=opus";
  }
  if (MediaRecorder.isTypeSupported("audio/mp4")) {
    return "audio/mp4";
  }
  if (MediaRecorder.isTypeSupported("audio/webm")) {
    return "audio/webm";
  }
  return "";
}

export function triggerHaptic(pattern: number | number[]): void {
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore haptic failures on unsupported devices.
  }
}

export async function acquireScreenWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    if (
      typeof navigator !== "undefined" &&
      "wakeLock" in navigator &&
      typeof navigator.wakeLock?.request === "function"
    ) {
      return await navigator.wakeLock.request("screen");
    }
  } catch {
    // Wake Lock can be denied in low-power mode or background tabs.
  }
  return null;
}

export async function releaseScreenWakeLock(
  sentinel: WakeLockSentinel | null
): Promise<void> {
  if (!sentinel) return;
  try {
    if (!sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // Ignore errors when wake lock is already released by the browser.
  }
}

export function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const errObj = error as {
    name?: string;
    message?: string;
    inner?: { name?: string };
  };
  if (
    errObj.name === "QuotaExceededError" ||
    errObj.inner?.name === "QuotaExceededError"
  ) {
    return true;
  }
  const msg = typeof errObj.message === "string" ? errObj.message : "";
  return /quota|storage.*full|disk.*full/i.test(msg);
}

export function classifyMicrophoneError(error: unknown): RecorderErrorDetail {
  const errName =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "";

  if (
    errName === "NotAllowedError" ||
    errName === "PermissionDeniedError" ||
    errName === "SecurityError"
  ) {
    return {
      kind: "permission-denied",
      title: "Microphone access is blocked",
      message:
        "Allow microphone access in your browser settings: in Chrome on Android, tap the site icon next to the address bar → Permissions → Microphone → Allow; in Safari on iPhone, tap aA (or Website Settings) → Microphone → Allow, then tap Record again.",
    };
  }

  if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
    return {
      kind: "no-microphone",
      title: "No microphone found",
      message:
        "No active microphone was detected on this device. Connect a microphone or check your device sound input settings, then try again.",
    };
  }

  if (errName === "NotReadableError" || errName === "TrackStartError") {
    return {
      kind: "mic-busy",
      title: "Microphone is busy",
      message:
        "Another app or call is using your microphone. Close the other audio app and tap Record again.",
    };
  }

  if (errName === "NotSupportedError") {
    return {
      kind: "unsupported",
      title: "Browser not supported",
      message:
        "Voice recording is not supported in this browser. Open Kōrero Notes in Chrome on Android or Safari on iOS.",
    };
  }

  return {
    kind: "generic",
    title: "Could not start recording",
    message:
      "Check that your microphone is connected and permitted in browser settings, then tap Record again.",
  };
}
