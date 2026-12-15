import type { AstroIntegration } from "astro";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createIndex } from "pagefind";
import type { PagefindServiceConfig } from "pagefind";
import sirv from "sirv";

export interface PagefindOptions {
  indexConfig?: PagefindServiceConfig;
}

export default function pagefind({ indexConfig }: PagefindOptions = {}): AstroIntegration {
  let clientDir: string | undefined;

  return {
    name: "pagefind",
    hooks: {
      "astro:config:setup": ({ config }) => {
        if (config.adapter) {
          clientDir = fileURLToPath(config.build.client);
        }
      },
      "astro:server:setup": ({ server, logger }) => {
        const outDir = clientDir ?? path.join(server.config.root, server.config.build.outDir);
        logger.debug(`Serving pagefind from ${outDir}`);

        const serve = sirv(outDir, {
          dev: true,
          etag: true,
        });

        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith("/pagefind/")) {
            serve(req, res, next);
          } else {
            next();
          }
        });
      },
      "astro:build:done": async ({ dir, logger }) => {
        const outDir = fileURLToPath(dir);
        const { index, errors: createErrors } = await createIndex(indexConfig);

        if (!index) {
          logger.error("Pagefind failed to create index");

          for (const error of createErrors) {
            logger.error(error);
          }

          return;
        }

        const { page_count, errors: addErrors } = await index.addDirectory({
          path: outDir,
        });

        if (addErrors.length) {
          logger.error("Pagefind failed to index files");

          for (const error of addErrors) {
            logger.error(error);
          }

          return;
        }

        logger.info(`Pagefind indexed ${page_count} pages`);

        const { outputPath, errors: writeErrors } = await index.writeFiles({
          outputPath: path.join(outDir, "pagefind"),
        });

        if (writeErrors.length) {
          logger.error("Pagefind failed to write index");

          for (const error of writeErrors) {
            logger.error(error);
          }

          return;
        }

        logger.info(`Pagefind wrote index to ${outputPath}`);
      },
    },
  };
}
