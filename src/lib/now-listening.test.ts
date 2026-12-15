import { deepStrictEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import { nowListeningFromComponents } from "./now-listening.ts";

const player = {
  status: { calculated: "playing", stale: false, orphaned: false },
  play: {
    data: {
      track: { name: "Song" },
      artists: [{ name: "Artist" }, { name: "Guest" }],
      album: { name: "Album" },
    },
  },
};

void test("selects only a playing source and returns minimal track metadata", () => {
  deepStrictEqual(
    nowListeningFromComponents([
      { mode: "client", players: { a: player } },
      { mode: "source", players: { b: player } },
    ]),
    { playing: true, title: "Song", artist: "Artist, Guest", album: "Album" },
  );
});

void test("ignores paused, stale, orphaned and incomplete players", () => {
  for (const status of [
    { ...player.status, calculated: "paused" },
    { ...player.status, stale: true },
    { ...player.status, orphaned: true },
    { calculated: "playing" },
  ]) {
    deepStrictEqual(
      nowListeningFromComponents([{ mode: "source", players: { a: { ...player, status } } }]),
      { playing: false },
    );
  }

  deepStrictEqual(
    nowListeningFromComponents([{ mode: "source", players: { a: { ...player, play: {} } } }]),
    { playing: false },
  );
});

void test("accepts a missing album and rejects a malformed upstream response", () => {
  deepStrictEqual(
    nowListeningFromComponents([
      {
        mode: "source",
        players: {
          a: {
            ...player,
            play: { data: { track: { name: "Song" }, artists: [{ name: "Artist" }] } },
          },
        },
      },
    ]),
    { playing: true, title: "Song", artist: "Artist", album: null },
  );
  throws(() => nowListeningFromComponents({}));
});
