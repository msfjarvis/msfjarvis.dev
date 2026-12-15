import { nowListeningFromComponents } from "../../lib/now-listening.ts";
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

export const GET: APIRoute = async () => {
  const token = env.MULTI_SCROBBLER_API_KEY;

  if (!token) {
    return unavailable();
  }

  try {
    const response = await fetch("https://listen.msfjarvis.dev/api/components", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      await response.body?.cancel();

      return unavailable();
    }

    const result = nowListeningFromComponents(await response.json());

    return Response.json(result, { headers: { "Cache-Control": "public, max-age=15" } });
  } catch {
    return unavailable();
  }
};

function unavailable(): Response {
  return Response.json(
    { error: "Listening status unavailable" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
