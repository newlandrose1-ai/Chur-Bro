import { useEffect, useState } from "react";

const BAR_COUNT = 20;
const IDLE_BARS = new Array<number>(BAR_COUNT).fill(0.14);

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function useAudioLevelMeter(
  stream: MediaStream | null,
  isRecording: boolean
): { levels: number[]; peakLevel: number } {
  const [levels, setLevels] = useState<number[]>(IDLE_BARS);
  const [peakLevel, setPeakLevel] = useState(0);

  useEffect(() => {
    if (!stream || !isRecording || typeof window === "undefined") {
      setLevels(IDLE_BARS);
      setPeakLevel(0);
      return;
    }

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioCtxCtor) {
      setLevels(IDLE_BARS);
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let audioCtx: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;

    try {
      audioCtx = new AudioCtxCtor();
      if (audioCtx.state === "suspended") {
        void audioCtx.resume().catch(() => undefined);
      }

      source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);

      const timeData = new Uint8Array(analyser.fftSize);
      const rollingBars = new Array<number>(BAR_COUNT).fill(0.14);
      const reducedMotion = prefersReducedMotion();
      let lastSampleAt = 0;
      const sampleIntervalMs = reducedMotion ? 220 : 55;

      const tick = (now: number) => {
        if (cancelled || !analyser) return;

        if (now - lastSampleAt >= sampleIntervalMs) {
          lastSampleAt = now;
          analyser.getByteTimeDomainData(timeData);

          let sumSquares = 0;
          for (let i = 0; i < timeData.length; i += 1) {
            const centered = (timeData[i] - 128) / 128;
            sumSquares += centered * centered;
          }
          const rms = Math.sqrt(sumSquares / timeData.length);
          const normalized = Math.min(1, Math.max(0.14, rms * 3.6));

          rollingBars.shift();
          rollingBars.push(normalized);
          setLevels([...rollingBars]);
          setPeakLevel(rms);
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    } catch {
      setLevels(IDLE_BARS);
    }

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (source) {
        try {
          source.disconnect();
        } catch {
          // Ignore disconnect errors during cleanup.
        }
      }
      if (analyser) {
        try {
          analyser.disconnect();
        } catch {
          // Ignore disconnect errors during cleanup.
        }
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
      }
    };
  }, [stream, isRecording]);

  return { levels, peakLevel };
}
