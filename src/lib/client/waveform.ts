// decodeAudioData resamples to its context's rate. 8 kHz is the lowest every browser must support
// (Web Audio spec) and plenty for a loudness envelope; 10 minutes decode to about 19 MB of samples.
const DECODE_RATE = 8000;
/** Mean squares kept per decoded file; each drawing averages these down to its own point count. */
const BINS = 4000;

/** Mean square of the samples in each of BINS equal slices of the soundtrack. */
export async function loadLoudness(url: string, signal?: AbortSignal): Promise<Float32Array> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`The audio request failed with ${response.status}`);
  const data = await response.arrayBuffer();
  const context = new OfflineAudioContext(1, 1, DECODE_RATE);
  const buffer = await context.decodeAudioData(data);
  return meanSquares(buffer.getChannelData(0), Math.min(BINS, buffer.length));
}

function meanSquares(samples: Float32Array, bins: number): Float32Array {
  const out = new Float32Array(bins);
  for (let bin = 0; bin < bins; bin += 1) {
    const start = Math.floor((bin * samples.length) / bins);
    const end = Math.max(start + 1, Math.floor(((bin + 1) * samples.length) / bins));
    let sum = 0;
    for (let i = start; i < end; i += 1) sum += samples[i] * samples[i];
    out[bin] = sum / (end - start);
  }
  return out;
}

/** 0 to 1 per point, loudest 1: the RMS of each point's share of the bins. */
export function levels(loudness: Float32Array, points: number): Float32Array {
  const count = Math.max(2, Math.min(points, loudness.length));
  const out = new Float32Array(count);
  if (loudness.length === 0) return out;
  let max = 0;
  for (let point = 0; point < count; point += 1) {
    const start = Math.floor((point * loudness.length) / count);
    const end = Math.max(start + 1, Math.floor(((point + 1) * loudness.length) / count));
    let sum = 0;
    for (let i = start; i < end; i += 1) sum += loudness[i];
    out[point] = Math.sqrt(sum / (end - start));
    max = Math.max(max, out[point]);
  }
  // The square root lifts quiet speech so it still reads beside the loudest moments.
  if (max > 0) for (let point = 0; point < count; point += 1) out[point] = Math.sqrt(out[point] / max);
  return out;
}

/** In a 1000 × 40 box, as the design draws it: a line over a filled area, both rising from the bottom. */
export function wavePaths(values: Float32Array): { line: string; fill: string } {
  const last = values.length - 1;
  let line = "";
  for (let i = 0; i <= last; i += 1) {
    const x = ((i / last) * 1000).toFixed(1);
    const y = (37 - values[i] * 31).toFixed(1);
    line += `${i === 0 ? "M" : " L"}${x} ${y}`;
  }
  return { line, fill: `${line} L1000 40 L0 40Z` };
}
