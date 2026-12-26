/* This module is the boundary that validates the untrusted upstream JSON. */
/* eslint-disable anti-slop/no-unknown-parameters, quality/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof */
export interface ListeningTrack {
  title: string;
  artist: string;
  album: string | null;
  url: string | null;
}

export interface LastPlayedTrack extends ListeningTrack {
  playedAt: string | null;
}

export type NowListening =
  | ({ playing: true } & ListeningTrack)
  | { playing: false; lastPlayed: LastPlayedTrack | null };

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  return Object.fromEntries(Object.entries(value));
}

function name(value: unknown): string | null {
  const result = record(value)?.name;

  return typeof result === "string" && result.trim() ? result.trim() : null;
}

const SPOTIFY_ID_RE = /^[A-Za-z0-9]+$/;

function spotifyTrackUrl(id: string): string | null {
  return SPOTIFY_ID_RE.test(id) ? `https://open.spotify.com/track/${id}` : null;
}

function firstTimestamp(...values: Array<unknown>): string | null {
  for (const value of values) {
    if (typeof value !== "string") {
      continue;
    }

    const trimmed = value.trim();

    if (trimmed && !Number.isNaN(Date.parse(trimmed))) {
      return trimmed;
    }
  }

  return null;
}

function normalizeSpotifyUrl(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("spotify:track:")) {
    return spotifyTrackUrl(trimmed.slice("spotify:track:".length));
  }

  try {
    const parsed = new URL(trimmed);

    if (
      parsed.protocol === "https:" &&
      (parsed.hostname === "open.spotify.com" || parsed.hostname.endsWith(".spotify.com"))
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

function spotifyUrlFromPlay(play: Record<string, unknown> | null): string | null {
  const meta = record(play?.meta);
  const metaUrl = record(meta?.url);
  const directUrl = normalizeSpotifyUrl(metaUrl?.web) ?? normalizeSpotifyUrl(metaUrl?.origin);

  if (directUrl) {
    return directUrl;
  }

  const data = record(play?.data);
  const track = record(data?.track);

  if (Array.isArray(track?.metadata)) {
    for (const candidate of track.metadata) {
      const entry = record(candidate);

      if (entry?.name !== "spotify" || typeof entry.id !== "string") {
        continue;
      }

      const id = entry.id.trim();
      const fromId = normalizeSpotifyUrl(id);

      if (fromId) {
        return fromId;
      }

      if (!entry.idType || entry.idType === "track") {
        const trackUrl = spotifyTrackUrl(id);

        if (trackUrl) {
          return trackUrl;
        }
      }
    }
  }

  const service = typeof meta?.musicService === "string" ? meta.musicService.toLowerCase() : "";
  const source = typeof meta?.source === "string" ? meta.source.toLowerCase() : "";

  if ((service === "spotify" || source === "spotify") && typeof meta?.trackId === "string") {
    return spotifyTrackUrl(meta.trackId.trim());
  }

  return null;
}

function trackFromPlay(play: Record<string, unknown> | null): ListeningTrack | null {
  const data = record(play?.data);
  const title = name(data?.track);

  const artist = Array.isArray(data?.artists)
    ? data.artists
        .map(name)
        .filter((item): item is string => item !== null)
        .join(", ")
    : "";

  if (!title || !artist) {
    return null;
  }

  return {
    title,
    artist,
    album: name(data?.album),
    url: spotifyUrlFromPlay(play),
  };
}

export function mergeLastPlayed(
  current: LastPlayedTrack | null,
  candidate: LastPlayedTrack | null,
): LastPlayedTrack | null {
  if (!current) {
    return candidate;
  }

  if (!candidate) {
    return current;
  }

  const currentMs = current.playedAt ? Date.parse(current.playedAt) : Number.NaN;
  const candidateMs = candidate.playedAt ? Date.parse(candidate.playedAt) : Number.NaN;

  if (!Number.isNaN(candidateMs) && (Number.isNaN(currentMs) || candidateMs > currentMs)) {
    return candidate;
  }

  return current;
}

/** Select the first actively playing source, or fall back to the most recent player track. */
export function nowListeningFromComponents(value: unknown): NowListening {
  if (!Array.isArray(value)) {
    throw new Error("Invalid components response");
  }

  let lastPlayed: LastPlayedTrack | null = null;

  for (const component of value) {
    const source = record(component);

    if (source?.mode !== "source") {
      continue;
    }

    const players = record(source.players);

    if (!players) {
      continue;
    }

    for (const candidate of Object.values(players)) {
      const player = record(candidate);
      const play = record(player?.play);
      const track = trackFromPlay(play);

      if (!track) {
        continue;
      }

      const status = record(player?.status);

      if (status?.calculated === "playing" && status.stale === false && status.orphaned === false) {
        return { playing: true, ...track };
      }

      const data = record(play?.data);
      const meta = record(play?.meta);

      const playedAt = firstTimestamp(
        data?.playDateCompleted,
        data?.playDate,
        player?.playLastUpdatedAt,
        player?.playerLastUpdatedAt,
        player?.playFirstSeenAt,
        meta?.seenAt,
      );

      lastPlayed = mergeLastPlayed(lastPlayed, { ...track, playedAt });
    }
  }

  return { playing: false, lastPlayed };
}

/** Extract source component identifiers for querying play history. */
export function sourceIdsFromComponents(value: unknown): Array<string> {
  if (!Array.isArray(value)) {
    return [];
  }

  const ids: Array<string> = [];

  for (const component of value) {
    const source = record(component);

    if (source?.mode !== "source") {
      continue;
    }

    if (typeof source.uid === "string" && source.uid.trim()) {
      ids.push(source.uid.trim());
    } else if (typeof source.id === "number" && Number.isFinite(source.id)) {
      ids.push(String(source.id));
    }
  }

  return ids;
}

/** Extract the most recent play from a `/api/components/{id}/plays` response. */
export function lastPlayedFromPlays(value: unknown): LastPlayedTrack | null {
  const payload = record(value);

  if (!Array.isArray(payload?.data)) {
    return null;
  }

  let lastPlayed: LastPlayedTrack | null = null;

  for (const entry of payload.data) {
    const item = record(entry);
    const play = record(item?.play);
    const track = trackFromPlay(play);

    if (!track) {
      continue;
    }

    const data = record(play?.data);
    const meta = record(play?.meta);

    const playedAt = firstTimestamp(
      item?.playedAt,
      data?.playDateCompleted,
      data?.playDate,
      item?.seenAt,
      item?.updatedAt,
      meta?.seenAt,
    );

    lastPlayed = mergeLastPlayed(lastPlayed, { ...track, playedAt });
  }

  return lastPlayed;
}
