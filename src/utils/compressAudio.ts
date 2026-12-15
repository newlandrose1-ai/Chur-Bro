const COMPRESS_THRESHOLD_BYTES = 10 * 1024 * 1024;
const TARGET_SAMPLE_RATE = 16_000;

function writeAsciiString(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) {
    view.setUint8(offset + i, value.charCodeAt(i));
  }
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const bytesPerSample = 2;
  const dataByteLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAsciiString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAsciiString(view, 8, "WAVE");
  writeAsciiString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono channel
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true); // 16-bit samples
  writeAsciiString(view, 36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export interface AudioCompressionResult {
  blob: Blob;
  wasCompressed: boolean;
}

/**
 * Downsamples audio > 10 MB to 16 kHz mono WAV when doing so reduces file size.
 * Falls back safely to the original Blob if decoding fails or if the original
 * compressed codec (such as low-bitrate Opus) is already smaller.
 */
export async function compressAudioIfNeeded(
  blob: Blob
): Promise<AudioCompressionResult> {
  if (blob.size <= COMPRESS_THRESHOLD_BYTES) {
    return { blob, wasCompressed: false };
  }

  if (
    typeof window === "undefined" ||
    (typeof window.AudioContext === "undefined" &&
      typeof window.OfflineAudioContext === "undefined")
  ) {
    return { blob, wasCompressed: false };
  }

  let audioCtx: AudioContext | null = null;
  try {
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtxCtor) {
      return { blob, wasCompressed: false };
    }

    audioCtx = new AudioCtxCtor();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);

    const frameCount = Math.max(
      1,
      Math.ceil(decoded.duration * TARGET_SAMPLE_RATE)
    );
    const offlineCtx = new OfflineAudioContext(
      1,
      frameCount,
      TARGET_SAMPLE_RATE
    );
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    const monoSamples = rendered.getChannelData(0);
    const compressedBlob = encodeMonoWav(monoSamples, TARGET_SAMPLE_RATE);

    if (compressedBlob.size < blob.size) {
      return { blob: compressedBlob, wasCompressed: true };
    }

    return { blob, wasCompressed: false };
  } catch {
    return { blob, wasCompressed: false };
  } finally {
    if (audioCtx) {
      await audioCtx.close().catch(() => undefined);
    }
  }
}
