import { bindings, defineConfig } from "cf/config";

export default defineConfig(() => {
  const isDrafts = process.env.INCLUDE_DRAFTS === "true";

  return {
    worker: {
      name: isDrafts ? "msfjarvis-dev-drafts" : "msfjarvis-dev",
      compatibilityDate: "2026-05-02",
      compatibilityFlags: ["global_fetch_strictly_public", "nodejs_compat"],
      entrypoint: "@astrojs/cloudflare/entrypoints/server",
      domains: [isDrafts ? "drafts.msfjarvis.dev" : "msfjarvis.dev"],
      observability: {
        enabled: false,
        headSamplingRate: 1,
        issues: { enabled: true },
        logs: { enabled: true, headSamplingRate: 1, persist: true, invocationLogs: true },
        traces: { enabled: true, persist: true, headSamplingRate: 1 },
      },
      env: {
        SESSION: bindings.kv({ id: "d80e75f48f7d4b4a8e1a4b2429eed8bc" }),
        VOTES: bindings.kv({ id: "65d9985da9e144079a1981c47e073848" }),
        VOTE_VISITOR_RATE_LIMITER: bindings.rateLimit({
          namespace: "197782341",
          simple: { limit: 10, period: 60 },
        }),
        VOTE_TARGET_RATE_LIMITER: bindings.rateLimit({
          namespace: "197782342",
          simple: { limit: 120, period: 60 },
        }),
        ASSETS: bindings.assets(),
      },
    },
  };
});
