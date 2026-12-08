import { migratedImages } from "../data/migrated-images.ts";
import { z } from "astro/zod";

export const MEDIA_BASE_URL = "https://media.msfjarvis.dev";
export const PROFILE_PHOTO_URL = `${MEDIA_BASE_URL}/site/harsh-shandilya.webp`;

export const httpsImageUrl = z.url({ protocol: /^https$/ });

export type MigratedImage = readonly [
  width: number,
  height: number,
  legacyLayout?: { small?: true; dark?: string },
];

const images: Readonly<Partial<Record<string, MigratedImage>>> = migratedImages;
const mediaPrefix = `${MEDIA_BASE_URL}/`;

export function getMigratedImage(src: string): MigratedImage | undefined {
  if (!src.startsWith(mediaPrefix)) return;

  const key = src.slice(mediaPrefix.length);

  return Object.hasOwn(images, key) ? images[key] : undefined;
}
