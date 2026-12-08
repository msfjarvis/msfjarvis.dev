import { MEDIA_BASE_URL } from "./media.ts";
import { imageMetadata } from "astro/assets/utils";

export interface ImageSize {
  width: number;
  height: number;
}

const probeBytes = 64 * 1024;
const timeoutMs = 5_000;
const maxConcurrentProbes = 8;

export function createCdnImageSizeLookup(fetchImage: typeof fetch = fetch) {
  const probes = new Map<string, Promise<ImageSize | undefined>>();
  const queue: Array<() => void> = [];
  let active = 0;

  return (src: string): Promise<ImageSize | undefined> | undefined => {
    if (!URL.canParse(src)) return;

    const url = new URL(src);

    if (url.origin !== MEDIA_BASE_URL || url.username || url.password) return;

    url.hash = "";
    const key = url.href;
    const cached = probes.get(key);

    if (cached) return cached;

    const probe = new Promise<ImageSize | undefined>((resolve) => {
      const start = () => {
        active++;
        void readCdnImageSize(key, fetchImage).then((size) => {
          resolve(size);
          active--;
          queue.shift()?.();
        });
      };

      if (active < maxConcurrentProbes) start();
      else queue.push(start);
    });

    probes.set(key, probe);

    return probe;
  };
}

async function readCdnImageSize(
  url: string,
  fetchImage: typeof fetch,
): Promise<ImageSize | undefined> {
  try {
    const response = await fetchImage(url, {
      headers: { Range: `bytes=0-${probeBytes - 1}` },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });

    const body = response.body;

    if (!body) return;

    if (!response.ok) {
      await body.cancel();

      return;
    }

    const reader = body.getReader();
    const prefix = new Uint8Array(probeBytes);
    let length = 0;

    try {
      while (length < prefix.length) {
        const { value, done } = await reader.read();

        if (done) break;

        const chunk = value.subarray(0, prefix.length - length);
        prefix.set(chunk, length);
        length += chunk.length;
      }

      const { width, height } = await imageMetadata(prefix.subarray(0, length), url);

      if (width > 0 && height > 0) return { width, height };
    } finally {
      await reader.cancel();
    }
  } catch {
    // A missing object or an unavailable CDN should not block publishing.
    // The browser and PhotoSwipe still size the image once it loads.
  }
}

export const getCdnImageSize = createCdnImageSizeLookup();
