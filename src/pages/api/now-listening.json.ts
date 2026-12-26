import {
  lastPlayedFromPlays,
  mergeLastPlayed,
  nowListeningFromComponents,
  sourceIdsFromComponents,
} from "../../lib/now-listening.ts";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

export const GET: APIRoute = async () => {
  const token = env.MULTI_SCROBBLER_API_KEY;

  if (!token) {
    return unavailable();
  }

  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };

  try {
    const response = await fetchJson("https://listen.msfjarvis.dev/api/components", headers);

    if (response === null) {
      return unavailable();
    }

    const components = await response.json();
    let result = nowListeningFromComponents(components);

    if (!result.playing) {
      const sourceIds = sourceIdsFromComponents(components);

      const playsResponses = await Promise.allSettled(
        sourceIds.map(async (id) => {
          const playsResponse = await fetchJson(
            `https://listen.msfjarvis.dev/api/components/${encodeURIComponent(id)}/plays?sort=playedAt&order=desc&limit=1`,
            headers,
          );

          return playsResponse ? lastPlayedFromPlays(await playsResponse.json()) : null;
        }),
      );

      let lastPlayed = result.lastPlayed;

      for (const entry of playsResponses) {
        if (entry.status === "fulfilled" && entry.value) {
          lastPlayed = mergeLastPlayed(lastPlayed, entry.value);
        }
      }

      result = { playing: false, lastPlayed };
    }

    return Response.json(result, { headers: { "Cache-Control": "public, max-age=15" } });
  } catch {
    return unavailable();
  }
};

async function fetchJson(url: string, headers: HeadersInit): Promise<Response | null> {
  const response = await fetch(url, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    await response.body?.cancel();

    return null;
  }

  return response;
}

function unavailable(): Response {
  return Response.json(
    { error: "Listening status unavailable" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
