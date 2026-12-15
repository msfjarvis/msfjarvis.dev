import { SITE_TITLE } from "../../consts";
import { createFeedEndpoint } from "../../lib/feed";
import { filterDrafts } from "../../utils";
import { getCollection } from "astro:content";

export const prerender = true;

const feedEndpoint = createFeedEndpoint({
  async getSources() {
    const notes = await getCollection("notes", filterDrafts);

    return [
      {
        entries: notes,
        urlBuilder: (entry, origin: string) => `${origin}/notes/${entry.id}/`,
      },
    ];
  },
  title: `Notes — ${SITE_TITLE}`,
  description: "Short notes by Harsh Shandilya",
  selfPath: (format) => `/notes/${format}`,
});

export const getStaticPaths = () => feedEndpoint.getStaticPaths();
export const GET = (context: Parameters<typeof feedEndpoint.GET>[0]) => feedEndpoint.GET(context);
