import { SITE_TITLE } from "../../consts";
import { createFeedEndpoint } from "../../lib/feed";
import { filterDrafts } from "../../utils";
import { getCollection } from "astro:content";

export const prerender = true;

const feedEndpoint = createFeedEndpoint({
  async getSources() {
    const posts = await getCollection("posts", filterDrafts);

    return [
      {
        entries: posts,
        urlBuilder: (entry, origin: string) => `${origin}/posts/${entry.id}/`,
      },
    ];
  },
  title: `Posts — ${SITE_TITLE}`,
  description: "Posts by Harsh Shandilya",
  selfPath: (format) => `/posts/${format}`,
});

export const getStaticPaths = () => feedEndpoint.getStaticPaths();
export const GET = (context: Parameters<typeof feedEndpoint.GET>[0]) => feedEndpoint.GET(context);
