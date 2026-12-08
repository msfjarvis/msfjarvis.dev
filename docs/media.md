# Editing and deploying media

Use the **Image** tool in Sveltia's Markdown editor to upload or select an image from Cloudflare R2. Supply alt text for the image and use **Title** for an optional visible caption. The CMS saves regular Markdown, not MDX image components:

```markdown
![A person petting Pluto, a golden retriever on a leash.](https://media.msfjarvis.dev/content/weeknotes/week-49-2026/pluto-pets.webp "[small] Met this gentle giant on our Sunday morning outing")
```

For a smaller standalone image, start **Title** with `[small]`, followed by a space and the caption. Use just `[small]` if you don't want a caption. The marker isn't displayed; the image is centered and capped at half the article width on larger screens. On mobile it can use the full width, and gallery images still follow the gallery grid. Remove the marker to restore normal width, even on migrated images.

Game covers, reel frames, and manual book covers also use the R2 picker. Open Library can still fill in a remote book cover. Images are served directly from the CDN; builds don't fetch them. Keep optional layout wrappers such as `<Gallery>` in raw mode, with blank lines around Markdown images inside the wrapper.

## One-time R2 setup

1. Create or select an R2 bucket (the CMS defaults to `blog-images`) and [attach `media.msfjarvis.dev` as its public custom domain](https://developers.cloudflare.com/r2/buckets/public-buckets/#connect-a-bucket-to-a-custom-domain). Keep any videos already served from this domain at their existing keys.
2. Upload the **contents** of `.worktrees/r2-media-upload/` from the original checkout before deploying the site. Each path is already the object key: `content/<collection>/<entry>/<filename>` for existing content, and `site/harsh-shandilya.webp` for the profile photo. For example, with an AWS CLI profile configured for R2:

   ```sh
   aws s3 cp r2-media-upload/ s3://blog-images/ --recursive \
     --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
   ```

   Don't add an extra prefix or delete existing bucket objects. If you need to recover the bundle from Git history, copy images from the parent of the migration commit, replacing `src/content/` with `content/`. Copy `public/harsh-shandilya.webp` to `site/harsh-shandilya.webp`.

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

Sveltia opens the library under `content/` so it can browse the migrated collection folders as well as new uploads. New files don't require a change to the migration's image metadata. Favicons, the touch icon, and generated Open Graph images are separate from editorial media.
