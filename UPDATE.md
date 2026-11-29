# One update cycle

The site is static. New public cases go into `content-inbox/ingest.json`. The value `last_ingest` in that file drives the **Last updated** time shown on the site (footer of every page, the home "Dots and Muse: newly added" band, and the `/stories/` header). Each browser renders it in the reader's locale (10 locales) with `Intl.DateTimeFormat`.

```bash
cd /workspace/always-on-usage
npm run update            # collect → apply → extract → build → deploy → verify → commit + push
```

The stages can also run one at a time: `npm run update -- collect`, `-- apply`, `-- extract`, `-- build`, `-- deploy`, `-- verify commit`. Flags: `--no-deploy`, `--no-push`, `--since=2026-10-01`.

## Stages

| # | Stage | Who | What happens |
|---|-------|-----|--------------|
| 0 | **X fetch** | **agent (x MCP)** | Run `search_posts_all` once per query in `scripts/sources.json → x_queries_for_runner` (8 queries: the three products, use-case variants of each, always-on agents, and named use cases such as rent, groceries, inbox, PRs, flights, job search). Use expansions `author_id,attachments.media_keys`, tweet fields `created_at,public_metrics,note_tweet` and media fields `url,preview_image_url`. **On HTTP 429, wait 60 s, then 120 s, then 240 s, and then give up on that query and move to the next one** (`x_runner_notes`). Save each raw response (use `write_to_file`) as `content-inbox/inbox/x/<query-key>-<timestamp>.json`. A plain array of `{id,author,text,date,likes,media}` is also accepted. |
| 1 | collect | script, headless | Sources, each best effort with its own skip log: **Hacker News** (Algolia API, more queries per product); **Reddit** `.json` and then **Reddit RSS** (`search.rss`; both are usually refused from datacenter IPs, so they get logged and skipped); **YouTube** (the public search page sorted by upload date, then each watch page for the full description, upload date and views; `products.*.youtube`); **GitHub search API** (repositories plus issues and discussions created since the cutoff; unauthenticated, so there is a 6.5 s pause between calls; `products.*.github`); **Medium** tag feeds (`medium_tags`; article pages return 403 but the feeds carry the full post); **dev.to** public API by tag (`devto_tags`); and official RSS (OpenAI, Meta Newsroom). It also normalises the X files from step 0 and moves them to `inbox/x/done/`. Dedupe works on normalised URL: X uses the post id and YouTube uses `yt:<video id>`. Dedupe runs against `public-cases.json`, `x-cases.json`, `ingest.json`, `queue/pending.json` and `queue/rejected.json`. A keyword filter decides the product. Excluded topics (crypto, memecoins, referral or invite codes and so on, matched on word boundaries) are dropped. Output: `content-inbox/queue/pending.json`. |
| 2 | **translate and curate** | **agent (LLM)** | For each pending item that is a real usage case, guide, warning or comparison, read the original. Then write one object into `content-inbox/queue/translated.json`. Use only facts in the source; never invent a result, quote or prompt. Items that are not usage (model launches, news, ads) go into `content-inbox/queue/rejected.json` as `{"id","url","reason"}`. |
| 3 | apply | script | Validates every translated item: https URL, author, product ∈ {openai-dots, meta-muse, grok-bot, multi}, type ∈ {field-case, guide, quota-report, comparison}, all 10 locales with a non-empty title and summary, a canonical X URL for X posts, no excluded topics, and not already published. Valid items are appended to `ingest.json` with `added_at`, and `last_ingest` is set to now. Invalid items stay in `translated.json` with an `errors` list. |
| 3b | extract | script | `scripts/extract_sources.py` fetches verbatim source material for public cases and for newly ingested GitHub, YouTube or forum items that arrived without an outline or media. It reads the README's first paragraph, bullets and images; the video description, chapters and thumbnail; or the forum first post, images and reply count. Results go to `content-inbox/source-extract.json`, keyed by URL. The step is incremental: only new URLs and earlier errors are fetched again. The case pages show this as "来源原文摘录", "视频章节" or "来源里的步骤 / 要点", always untranslated and marked as verbatim. |
| 4 | build | script | `BASE=/ node gen.mjs && vite build`. Each item gets a stable page at `/cases/<x-author-postid \| yt-id \| gh-owner-repo \| medium-slug \| hn-id \| web-…>.html`. Every case page shows a **资料完整度** checklist (author and link, what was built, verbatim excerpt, media, steps or chapters, verbatim prompt, results or numbers, risks, related entries). Each field is ✓ or —, and — means the source didn't give it; it is never filled in. Aggregate pages are rebuilt from the same data: `/topics/` (one page per scenario), `/compare-use-cases.html` (scenario × product counts) and `/digest/` (ISO weeks by post date, weeks with ≥5 items). |
| 5 | deploy | script (CI) | `scripts/mk_worker.mjs` writes the router Worker (`/tmp/w.mjs`, path index only) and the asset manifest; `scripts/deploy_assets.mjs` uploads changed files to **Workers Static Assets** and the Worker with an `ASSETS` binding, smoke-checks `/`, `/stories/`, `/cases/`, `/data/updated.json` and auto-rolls back to the previous version if any is not 200. Needs `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` (repo secrets). The Cloudflare MCP `execute` tool cannot upload assets (the upload JWT must be the Authorization header), so agents deploy with `gh workflow run update.yml -R SiinXu/always-on-usage`. |
| 6 | verify | script | Polls https://usage.incidental.site/ until the page contains the new `last_ingest`. Propagation takes about 20 s. |
| 7 | commit + push | script | `git add -A && git commit -m "ingest: N items, last_ingest …" && git push` |

### translated.json item shape

Optional fields shown on the case page when the source has them: `outline` (array of verbatim steps or chapters), `prompt` (a verbatim prompt or config quoted by the author), `views` (YouTube). Leave them out when the source doesn't have them.

```json
{"id":"x:2105612186450297061","url":"https://x.com/AI_MrWhite/status/2105612186450297061",
 "source":"x","source_name":"X","author":"AI_MrWhite","date":"2026-10-01","likes":0,
 "product":"openai-dots","type":"field-case","media":["https://pbs.twimg.com/media/….jpg"],
 "text":"<verbatim post text, shown as the author's own words>",
 "tr":{"zh-CN":{"title":"…","summary":"…"},"zh-TW":{…},"en":{…},"ja":{…},"ko":{…},"ms":{…},"vi":{…},"fr":{…},"es":{…},"de":{…}}}
```

Translation rules:
- Write the summary from the source: what was built, how, and the stated result.
- If the source has no number, there is no number.
- Do not use promotional hooks.
- Leave brand names (Dots, Muse, Grok Bot) as they are.

## Which steps need agent tools

- **x MCP** is needed for step 0. X has no headless public API on this box.
- **LLM** is needed for step 2: the relevance call and the 10-locale title and summary. There is no headless translation, so untranslated items wait in `queue/pending.json`. Nothing reaches the site untranslated.
- **Cloudflare MCP** is needed for step 5, but only when no API token is in the environment.
- Everything else runs headless: HN, RSS, YouTube, GitHub, Medium, dev.to, Reddit best effort, source extraction, dedupe, validation, build, verify and git.
- Not collectable from this box (checked on 2026-10-15): Reddit (403 or login wall for .json, RSS and pages), Product Hunt (JS-only pages), Substack search (no public endpoint), and Medium article pages (403; use the feeds instead).

## Files

- `scripts/update.mjs`: the pipeline.
- `scripts/sources.json`: queries, RSS feeds, product match rules and exclusions.
- `scripts/mk_worker.mjs` (since 2026-11-29): file bodies are **Workers Static Assets** (limits: 25 MiB per file, 20,000 files on Free / 100,000 on Paid; today ~3,200 files, largest `data/cases.json` ~10.5 MB). The Worker holds only the path index (~0.3 MB) and reads bodies through `env.ASSETS` with `run_worker_first`, so URLs, 301s, headers, `?lang=` rewrite and the content-hash edge cache are unchanged and Worker memory no longer grows with content. Until 11-29 the whole site was one brotli blob that each isolate inflated with `node:zlib`; on 11-29 13:42Z the raw site passed 128 MiB (135,079,902 B) and every request threw `RangeError: Memory limit exceeded` (CF 1101). Verify (`npm run update -- verify`) now exits non-zero unless all core URLs are 200 and live `/data/updated.json` shows the new `last_ingest`.
- `scripts/extract_sources.py`: verbatim README, video and forum excerpts → `content-inbox/source-extract.json`.
- `content-inbox/ingest.json`: published incremental items plus `last_ingest`.
- `content-inbox/queue/{pending,translated,rejected}.json`: the work queue.
- `content-inbox/inbox/x/`: raw X responses dropped there by the runner.
- `content-inbox/x-cases.json` + `x-stories-i18n.json` + `x-source-posts.json`: the long-form X stories under `/stories/`. Each story has zh-CN facts, rewrites in the other 9 locales, and the verbatim post text and media re-fetched from X.

## Scheduled run (GitHub Actions)

`.github/workflows/update.yml` runs every 6 hours (`23 */6 * * *` UTC), on manual dispatch, and when an agent pushes `content-inbox/queue/translated.json`. It runs collect → apply → extract → build → commit + push, all headless. Deploy and verify run only when the repo secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exist. Until then the run logs a warning and the live Worker stays as it is, so an agent still deploys through Cloudflare MCP (step 5).

Still agent-only, not in Actions:
- step 0, X fetch (x MCP)
- step 2, relevance check and 10-locale translation (LLM)

An agent routine (1–2 times a day) should `git pull`, run steps 0 and 2, and push `translated.json`. The push triggers the workflow, which publishes the items.

`commit` now runs `git pull --rebase` before pushing, so agent pushes and CI pushes don't reject each other.
