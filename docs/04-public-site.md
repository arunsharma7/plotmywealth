# Public site without accounts

Plot My Wealth ships **two apps from one codebase**: the self-hosted Docker container (see [Self-hosting](03-self-hosting-unraid.md)) and this static public playground. `npm run build:public` writes the app as static files to `dist-public`. People enter their own numbers, and nothing is saved anywhere but in their browser tab (or up to 30 minutes when added to a phone's home screen). There are no accounts, and PocketBase isn't in the files.

## What differs from the container

| | Container | Public build |
| --- | --- | --- |
| Accounts and saved plans | Yes, in PocketBase | None. A plan ends with the visit and can be downloaded as a file |
| Server | PocketBase | Any host for static files |
| Service worker | Yes | No |
| Overseas FX rate lookup | Optional today-only ECB lookup (`src/lib/fxRates.ts`) | Omitted; rates are entered manually |
| Sending data | To its own server when signed in (or currency code only for FX lookup) | Blocked by the page's Content Security Policy (`connect-src 'none'`) |

How long a plan lasts without an account is the same in both. See [Architecture](01-architecture.md#plans-without-an-account).

## How it works

- `src/edition.ts` says whether the build has accounts. Pages ask it before they show anything about signing in.
- In the mode `public`, `vite.config.ts` puts `src/storage/noAccounts.ts` in the place of the two PocketBase modules, adds the policy to `index.html` and writes a `_headers` file for hosts that read one.
- `site/` holds the files that only the public site has: `404.html`, `robots.txt`, `sitemap.xml` and the picture for link previews, `og.png`.
- `src/brand.ts` holds the name, the site's address, and the title and description that search engines show.
- `_headers` asks search engines to skip the `workers.dev` and `pages.dev` addresses, so only the site's own address is listed.
- `scripts/check.sh` builds it and fails when the files hold anything that can reach a server.

## Publish it

The site is https://plotmywealth.com, on Cloudflare Workers, which builds it from this repository after every merge to `main`. `wrangler.jsonc` says what it serves. Its settings there:

- **Name:** `plotmywealth`, the same as in `wrangler.jsonc`
- **Build command:** `npm run build:public`
- **Deploy command:** `npx wrangler deploy`
- **Preview builds:** off, because anyone could open them

On Cloudflare Pages the build output directory is `dist-public`, with no framework preset. It doesn't need `wrangler.jsonc`.

Pages are addressed after a `#`, so the host needs no rewrite rules, and any other address gets `404.html`. The files expect to be at the root of the address. Any other host for static files over https works too, if it can send the headers in `_headers`.

Leave the host's own visitor statistics off (Web Analytics on Cloudflare), or change the privacy text in `src/features/help/guides.ts` to match. The policy blocks scripts from other addresses, so statistics that need one wouldn't run anyway.

## Look at it first

```bash
npm run build:public
npx vite preview --outDir dist-public
```
