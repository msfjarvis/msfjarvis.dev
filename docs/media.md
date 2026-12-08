# Editing and deploying media

Use Sveltia's **Image** tool to upload or select an image from Cloudflare R2. **Source** becomes the image URL, **Alt Text** describes the image, and **Title** becomes an optional visible caption for a standalone image. No `Figure` or image imports are needed. If you're typing the Markdown yourself, put each standalone image in its own paragraph.

## Before → after: replacing `<Figure>`

### Standalone image without a caption

**Before**

```mdx
import Figure from "@components/Figure.astro";
import aps_banner from "./aps_banner.webp";

<Figure src={aps_banner} alt="New icon" />
```

**After** — choose the source, enter the alt text, and leave **Title** blank.

```markdown
![New icon](https://media.msfjarvis.dev/content/posts/aps-july-release/aps_banner.webp)
```

### Standalone image with a caption

**Before**

```mdx
<Figure src={control} alt="Jesse Faden aims at the Mold" title="The Mold gives me the creeps" />
```

**After** — enter `The Mold gives me the creeps` in **Title**. Keep the image description in **Alt Text**.

```markdown
![Jesse Faden aims at the Mold](https://media.msfjarvis.dev/content/weeknotes/week-23-2026/control.webp "The Mold gives me the creeps")
```

Use `![](URL "Caption")` if the image is decorative and doesn't need alt text. A caption isn't a replacement for alt text on an informative image.

### Small image (`small={true}`)

**Before**

```mdx
<Figure src={pluto_pets} alt="A person petting Pluto" title="Met this gentle giant" small={true} />
```

**After** — enter `[small] Met this gentle giant` in **Title**. Enter just `[small]` for a small image without a caption.

```markdown
![A person petting Pluto](https://media.msfjarvis.dev/content/weeknotes/week-49-2026/pluto-pets.webp "[small] Met this gentle giant")
```

The marker is hidden on the site. The image is centered and capped at half the article width from 768px up; on mobile it can use the full width. Remove `[small]` to restore normal width, including on migrated images. Gallery images follow the grid, and screenshots in a side-by-side video row fit the media column.

### Images in a gallery

**Before**

```mdx
<Gallery>
  <Figure src={sadak_chaap_achaari_malai} alt="Achaari malai chaap" />
  <Figure src={sadak_chaap_achaari} alt="Achaari chaap with onions" title="This was the best one" />
</Gallery>
```

**After** — keep the `import Gallery from "@components/Gallery.astro";` at the top of the MDX body. In Sveltia's **Raw** mode, put the Markdown images inside the wrapper, with a blank line before, between, and after them. Don't indent the image lines.

```mdx
<Gallery>

![Achaari malai chaap](https://media.msfjarvis.dev/content/weeknotes/week-49-2026/sadak-chaap-achaari-malai.webp)

![Achaari chaap with onions](https://media.msfjarvis.dev/content/weeknotes/week-49-2026/sadak-chaap-achaari.webp "This was the best one")

</Gallery>
```

### Screenshot in a video row

**Before**, inside a `<VideoRow>`:

```mdx
<div slot="media">
  <Figure src={weird_pills} small={true} />
</div>
```

**After** — keep the existing `<VideoRow>` and its slots. Edit in **Raw** mode and put the Markdown on its own unindented line inside the media slot.

```mdx
<div slot="media">

![](https://media.msfjarvis.dev/content/posts/mistakes-i-made-with-shared-transitions-in-compose/weird-pills.webp "[small]")

</div>
```

### Light and dark variants (`srcDark`)

**Before**

```mdx
<Figure
  src={bsky_spam_post_light}
  srcDark={bsky_spam_post_dark}
  alt="Screenshot of a Bluesky spam post"
/>
```

**After** — upload both variants with Sveltia's **Image** tool, then switch to **Raw** mode. Add the import once at the top of the MDX body and wrap the two Markdown images in `<LightDark>`. The first image is light; the second is dark. Leave blank lines around and between them.

```mdx
import LightDark from "@components/LightDark.astro";

<LightDark>

![Screenshot of a Bluesky spam post](https://media.msfjarvis.dev/content/posts/my-first-spam-webmention/bsky-spam-post-light.webp "A spam post bridged over as a Webmention")

![Screenshot of a Bluesky spam post](https://media.msfjarvis.dev/content/posts/my-first-spam-webmention/bsky-spam-post-dark.webp)

</LightDark>
```

The browser selects a variant based on the reader's color scheme. The first image supplies the shared alt text, caption, and optional `[small]` marker. The second supplies only the dark URL. No filename convention or metadata entry is needed.

Game covers, reel frames, and manual book covers also use the R2 picker. Open Library can still fill in a remote book cover. Images are served directly from the CDN and aren't re-encoded. During the build, Astro reads a small prefix of each CDN image to reserve space before it loads. If the size can't be read, the browser sizes the image when it loads.

## One-time R2 setup

1. Create or select an R2 bucket (the CMS defaults to `blog-images`) and [attach `media.msfjarvis.dev` as its public custom domain](https://developers.cloudflare.com/r2/buckets/public-buckets/#connect-a-bucket-to-a-custom-domain). Keep any videos already served from this domain at their existing keys.
2. Upload the **contents** of `.worktrees/r2-media-upload/` from the original checkout before deploying the site. Each path is already the object key: `content/<collection>/<entry>/<filename>` for existing content, and `site/harsh-shandilya.webp` for the profile photo. For example, with an AWS CLI profile configured for R2:

   ```sh
   aws s3 cp .worktrees/r2-media-upload/ s3://blog-images/ --recursive \
     --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
   ```

   Run this from the original checkout. Don't add an extra prefix or delete existing bucket objects. If you need to recover the bundle from Git, use the private full-history archive, not the public Astro-only history. Copy images from the parent of the R2 migration commit in the archive, replacing `src/content/` with `content/`. Copy `public/harsh-shandilya.webp` to `site/harsh-shandilya.webp`.

3. Create an **Object Read & Write** R2 token scoped to this bucket. Set `PUBLIC_R2_ACCOUNT_ID`, `PUBLIC_R2_ACCESS_KEY_ID`, and (if different from the default) `PUBLIC_R2_BUCKET` in the site build environment; see [`.env.example`](../.env.example). The CMS uploader is disabled without the two public IDs. Enter the **Secret Access Key** only when Sveltia prompts for it in the browser; don't put it in the build environment or in Git.
4. Set the [bucket CORS policy](https://sveltiacms.app/docs/media/cloudflare-r2#cors) to allow the CMS origin, for example:

   ```json
   [
     {
       "AllowedOrigins": ["https://msfjarvis.dev"],
       "AllowedMethods": ["GET", "PUT", "DELETE", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3000
     }
   ]
   ```

   Add any other origin (including its port, if any) only if you need to upload from a preview or local CMS.

5. Verify a migrated URL opens on the CDN, then try uploading an image and confirm the CMS inserts a `https://media.msfjarvis.dev/content/…` URL and commits only the text.

Sveltia opens the library under `content/` so it can browse the migrated collection folders as well as new uploads. Favicons and the Apple touch icon live under `site/` on R2. Open Graph images are generated at build time.
