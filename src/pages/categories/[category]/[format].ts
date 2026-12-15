import { SITE_TITLE, WEEKNOTES_LEGACY_CUTOFF } from "../../../consts";
import { FEED_FORMATS, FEED_SERIALIZERS, buildFeedFromSources } from "../../../lib/feed";
import { filterDrafts, getContentCacheKey, slugify } from "../../../utils";
import type { APIContext } from "astro";
import { getCollection } from "astro:content";

export const prerender = true;

interface CategoryFeedProps {
  categoryName: string;
  filteredPosts: Awaited<ReturnType<typeof getCollection<"posts">>>;
  filteredWeeknotes: Awaited<ReturnType<typeof getCollection<"weeknotes">>>;
}

export async function getStaticPaths() {
  const [posts, weeknotes] = await Promise.all([
    getCollection("posts", filterDrafts),
    getCollection("weeknotes", filterDrafts),
  ]);

  const catNames = new Set([...posts, ...weeknotes].flatMap((e) => e.data.categories));

  return [...catNames].flatMap((name) => {
    const slug = slugify(name);
    const filteredPosts = posts.filter((e) => e.data.categories.map(slugify).includes(slug));

    const filteredWeeknotes = weeknotes.filter((e) =>
      e.data.categories.map(slugify).includes(slug),
    );

    return FEED_FORMATS.map((format) => ({
      params: { category: slug, format },
      cacheKey: `${name}:${format}:${getContentCacheKey([...filteredPosts, ...filteredWeeknotes])}`,
      props: {
        categoryName: name,
        filteredPosts,
        filteredWeeknotes,
      } satisfies CategoryFeedProps,
    }));
  });
}

export async function GET(context: APIContext<CategoryFeedProps>) {
  const { category, format } = context.params;

  if (!category || !format) {
    return new Response("Bad Request", { status: 400 });
  }

  // SAFETY: Astro attaches these props from the matching getStaticPaths entry for this prerendered route.
  const { categoryName, filteredPosts, filteredWeeknotes } = context.props;

  if (!categoryName) {
    return new Response("Internal Error", { status: 500 });
  }

  const feedFormat = FEED_FORMATS.find((candidate) => candidate === format);

  if (!feedFormat) {
    return new Response("Not Found", { status: 404 });
  }

  const serializer = FEED_SERIALIZERS[feedFormat];

  return buildFeedFromSources({
    context,
    sources: [
      {
        entries: filteredPosts,
        urlBuilder: (entry, origin) => `${origin}/posts/${entry.id}/`,
      },
      {
        entries: filteredWeeknotes,
        urlBuilder: (entry, origin) =>
          entry.data.date < WEEKNOTES_LEGACY_CUTOFF
            ? `${origin}/posts/weeknotes-${entry.id}/`
            : `${origin}/weeknotes/${entry.id}/`,
      },
    ],
    serializer,
    title: `${categoryName} — ${SITE_TITLE}`,
    description: `Posts in the ${categoryName} category`,
    selfPath: `/categories/${category}/${format}`,
  });
}
