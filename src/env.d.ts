declare namespace Cloudflare {
  interface Env {
    MULTI_SCROBBLER_API_KEY?: string;
  }
}

declare module "virtual:site-feeds" {
  import type { AlternateFeed } from "./lib/feed.ts";

  export const feeds: Array<AlternateFeed>;
}
