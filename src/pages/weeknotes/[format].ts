import { SITE_TITLE, WEEKNOTES_LEGACY_CUTOFF } from "../../consts";
import { createFeedEndpoint } from "../../lib/feed";
import { filterDrafts } from "../../utils";
import { getCollection } from "astro:content";

export const prerender = true;

const feedEndpoint = createFeedEndpoint({
  async getSources() {
    const weeknotes = await getCollection("weeknotes", filterDrafts);

    return [
      {
        entries: weeknotes,
        urlBuilder: (entry, origin: string) =>
          // Pre-cutoff weeknotes were originally published under /posts/weeknotes-<id>/
          entry.data.date < WEEKNOTES_LEGACY_CUTOFF
            ? `${origin}/posts/weeknotes-${entry.id}/`
            : `${origin}/weeknotes/${entry.id}/`,
      },
    ];
  },
  title: `Weeknotes — ${SITE_TITLE}`,
  description: "Weekly notes by Harsh Shandilya",
  selfPath: (format) => `/weeknotes/${format}`,
});

export const getStaticPaths = () => feedEndpoint.getStaticPaths();
export const GET = (context: Parameters<typeof feedEndpoint.GET>[0]) => feedEndpoint.GET(context);
