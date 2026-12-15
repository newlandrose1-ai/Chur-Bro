import { CheckCircle2, Loader2, Mic, Radio } from "lucide-react";

export type PrimaryRecorderState = "ready" | "recording" | "processing";

interface RecorderStateStepperProps {
  primaryState: PrimaryRecorderState;
}

const STATES: Array<{
  id: PrimaryRecorderState;
  label: string;
}> = [
  { id: "ready", label: "Ready" },
  { id: "recording", label: "Recording" },
  { id: "processing", label: "Processing" },
];

export function RecorderStateStepper({
  primaryState,
}: RecorderStateStepperProps) {
  return (
    <ol
      aria-label="Recorder states"
      className="grid w-full max-w-xs grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-1"
    >
      {STATES.map((item) => {
        const isActive = item.id === primaryState;
        return (
          <li
            key={item.id}
            aria-current={isActive ? "step" : undefined}
            className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
              isActive
                ? item.id === "recording"
                  ? "bg-[#B91C1C] text-white"
                  : "bg-[#0F523E] text-white"
                : "text-[#525E58]"
            }`}
          >
            {item.id === "ready" && (
              <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {item.id === "recording" && (
              <Radio
                className={`h-3.5 w-3.5 shrink-0 ${
                  isActive ? "motion-safe:animate-pulse" : ""
                }`}
                aria-hidden="true"
              />
            )}
            {item.id === "processing" &&
              (isActive ? (
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 opacity-60"
                  aria-hidden="true"
                />
              ))}
            <span>{item.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

interface RecorderWaveformProps {
  levels: number[];
  isRecording: boolean;
  isProcessing: boolean;
}

export function RecorderWaveform({
  levels,
  isRecording,
  isProcessing,
}: RecorderWaveformProps) {
  return (
    <div
      role="img"
      aria-label={
        isRecording
          ? "Live microphone audio level meter"
          : isProcessing
            ? "Audio waveform processing"
            : "Microphone level meter idle"
      }
      className="mt-4 flex h-12 w-full max-w-[260px] items-center justify-center gap-1.5 px-2"
    >
      {levels.map((level, index) => {
        const heightPercent = isRecording
          ? Math.round(level * 100)
          : isProcessing
            ? 24 + ((index % 3) * 14)
            : 16;

        return (
          <span
            key={index}
            aria-hidden="true"
            className={`w-1.5 rounded-full transition-[height,background-color] duration-75 motion-reduce:transition-none ${
              isRecording
                ? "bg-[#B91C1C]"
                : isProcessing
                  ? "bg-[#0F523E]/60"
                  : "bg-zinc-300"
            }`}
            style={{ height: `${heightPercent}%` }}
          />
        );
      })}
    </div>
  );
}
