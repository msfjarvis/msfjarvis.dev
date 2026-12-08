import { z } from "astro/zod";

export const MEDIA_BASE_URL = "https://media.msfjarvis.dev";
export const PROFILE_PHOTO_URL = `${MEDIA_BASE_URL}/site/harsh-shandilya.webp`;

export const httpsImageUrl = z.url({ protocol: /^https$/ });
