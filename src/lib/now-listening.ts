/* This module is the boundary that validates the untrusted upstream JSON. */
/* eslint-disable anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof */
export type NowListening =
  | { playing: false }
  | { playing: true; title: string; artist: string; album: string | null };

function record(value: unknown): Record<string, unknown> | null {
  // SAFETY: The checked value is a non-null, non-array object with unknown properties.
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function name(value: unknown): string | null {
  const result = record(value)?.name;

  return typeof result === "string" && result.trim() ? result.trim() : null;
}

/** Select the first actively playing source; never expose the raw player data. */
export function nowListeningFromComponents(value: unknown): NowListening {
  if (!Array.isArray(value)) throw new Error("Invalid components response");

  for (const component of value) {
    const source = record(component);

    if (source?.mode !== "source") continue;
    const players = record(source.players);

    if (!players) continue;

    for (const candidate of Object.values(players)) {
      const player = record(candidate);
      const status = record(player?.status);

      if (status?.calculated !== "playing" || status.stale !== false || status.orphaned !== false)
        continue;
      const data = record(record(player?.play)?.data);
      const title = name(data?.track);

      const artist = Array.isArray(data?.artists)
        ? data.artists
            .map(name)
            .filter((item): item is string => item !== null)
            .join(", ")
        : "";

      if (title && artist) return { playing: true, title, artist, album: name(data?.album) };
    }
  }

  return { playing: false };
}
