import { deepStrictEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import {
  lastPlayedFromPlays,
  mergeLastPlayed,
  nowListeningFromComponents,
  sourceIdsFromComponents,
} from "./now-listening.ts";

const player = {
  status: { calculated: "playing", stale: false, orphaned: false },
  playLastUpdatedAt: "2026-12-25T10:00:00.000Z",
  play: {
    data: {
      track: {
        name: "Song",
        metadata: [{ name: "spotify", id: "4uLU6hMCjMI75M1A2tKUQC", idType: "track" }],
      },
      artists: [{ name: "Artist" }, { name: "Guest" }],
      album: { name: "Album" },
    },
    meta: {
      url: {
        web: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
      },
    },
  },
};

void test("selects only a playing source and returns minimal track metadata with Spotify URL", () => {
  deepStrictEqual(
    nowListeningFromComponents([
      { mode: "client", players: { a: player } },
      { mode: "source", players: { b: player } },
    ]),
    {
      playing: true,
      title: "Song",
      artist: "Artist, Guest",
      album: "Album",
      url: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
    },
  );
});

void test("falls back to the most recent paused, stale, or orphaned player as lastPlayed", () => {
  deepStrictEqual(
    nowListeningFromComponents([
      {
        mode: "source",
        players: {
          older: {
            ...player,
            status: { ...player.status, calculated: "paused" },
            playLastUpdatedAt: "2026-12-25T09:00:00.000Z",
            play: {
              data: { track: { name: "Older Song" }, artists: [{ name: "Artist" }] },
            },
          },
          newer: {
            ...player,
            status: { ...player.status, stale: true },
            playLastUpdatedAt: "2026-12-25T10:30:00.000Z",
            play: {
              data: {
                track: { name: "Newer Song" },
                artists: [{ name: "Artist" }],
                album: { name: "Album" },
              },
              meta: {
                musicService: "spotify",
                trackId: "1234567890abcdef",
              },
            },
          },
        },
      },
    ]),
    {
      playing: false,
      lastPlayed: {
        title: "Newer Song",
        artist: "Artist",
        album: "Album",
        url: "https://open.spotify.com/track/1234567890abcdef",
        playedAt: "2026-12-25T10:30:00.000Z",
      },
    },
  );
});

void test("ignores incomplete players and unsafe non-Spotify URLs", () => {
  deepStrictEqual(
    nowListeningFromComponents([
      {
        mode: "source",
        players: {
          a: {
            status: { calculated: "playing", stale: false, orphaned: false },
            play: {
              data: { track: { name: "Song" }, artists: [{ name: "Artist" }] },
              meta: { url: { web: "javascript:alert(1)", origin: "https://example.com/track/1" } },
            },
          },
        },
      },
    ]),
    { playing: true, title: "Song", artist: "Artist", album: null, url: null },
  );

  deepStrictEqual(
    nowListeningFromComponents([{ mode: "source", players: { a: { ...player, play: {} } } }]),
    { playing: false, lastPlayed: null },
  );
});

void test("extracts Spotify URL from track metadata and rejects malformed upstream responses", () => {
  deepStrictEqual(
    nowListeningFromComponents([
      {
        mode: "source",
        players: {
          a: {
            ...player,
            play: {
              data: {
                track: {
                  name: "Song",
                  metadata: [{ name: "spotify", id: "spotify:track:6rqhFgbbKwnb9MLmUQDhG6" }],
                },
                artists: [{ name: "Artist" }],
              },
            },
          },
        },
      },
    ]),
    {
      playing: true,
      title: "Song",
      artist: "Artist",
      album: null,
      url: "https://open.spotify.com/track/6rqhFgbbKwnb9MLmUQDhG6",
    },
  );
  throws(() => nowListeningFromComponents({}));
});

void test("extracts source ids and most recent play from plays history", () => {
  deepStrictEqual(
    sourceIdsFromComponents([
      { mode: "client", uid: "lastfm-client", id: 1 },
      { mode: "source", uid: "spotify-main", id: 2 },
      { mode: "source", id: 3 },
    ]),
    ["spotify-main", "3"],
  );

  const fromPlays = lastPlayedFromPlays({
    data: [
      {
        playedAt: "2026-12-25T11:00:00.000Z",
        play: {
          data: {
            track: { name: "History Song" },
            artists: [{ name: "History Artist" }],
            album: { name: "History Album" },
          },
          meta: {
            url: { web: "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b" },
          },
        },
      },
    ],
  });

  deepStrictEqual(fromPlays, {
    title: "History Song",
    artist: "History Artist",
    album: "History Album",
    url: "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b",
    playedAt: "2026-12-25T11:00:00.000Z",
  });

  deepStrictEqual(
    mergeLastPlayed(
      {
        title: "Older",
        artist: "A",
        album: null,
        url: null,
        playedAt: "2026-12-25T10:00:00.000Z",
      },
      fromPlays,
    ),
    fromPlays,
  );
});
