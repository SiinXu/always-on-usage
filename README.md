# Always-on Usage

<p align="center">
  <img src=".github/readme/banner.webp" alt="Always-on Usage homepage hero" width="100%">
</p>

<p align="center">
  [![Live](https://img.shields.io/badge/live-usage.incidental.site-2f4f3e?style=flat-square)](https://usage.incidental.site/)
  ![Updates](https://img.shields.io/badge/updates-every_6_hours-5a4a32?style=flat-square)
  ![License](https://img.shields.io/badge/license-see_sources-555555?style=flat-square)
</p>

A usage and workflow encyclopedia for always-on agents — which setups last, what burns quota, and copyable public cases, each with its author and source link.

**Live site:** [https://usage.incidental.site/](https://usage.incidental.site/)

The homepage currently lists **3,004 public entries** and **26 X case studies**.


## Screenshots

<p align="center">
  <img src=".github/readme/desktop-light.webp" alt="Always-on Usage on a desktop, light theme" width="78%">
  &nbsp;
  <img src=".github/readme/mobile-light.webp" alt="Always-on Usage on a phone, light theme" width="20%">
</p>

<p align="center">
  <img src=".github/readme/desktop-dark.webp" alt="Always-on Usage on a desktop, dark theme" width="78%">
</p>


## Highlights

- Field cases, guides, templates and quota reports, organised by product and scenario
- A copy library you can filter, plus an on-page calculator for bot count and cadence
- Every published item keeps a source URL and author; rights stay with the original publishers
- Interface and entries are translated into ten locales
- A written guide on making Claude Code and Cursor usage last longer

## Data sources and licences

New public cases are collected, best-effort, from:

- Hacker News (Algolia API)
- YouTube public upload pages
- GitHub Search (repositories, issues and discussions)
- Medium tag feeds
- the dev.to public API
- official RSS feeds (including OpenAI and Meta Newsroom)
- Reddit JSON/RSS when the network allows it (often skipped from datacentre IPs)
- X posts only when raw files have already been dropped into the inbox — there is no public X API in this pipeline

Each source is logged and skipped on failure; the previous ingest is kept. Items are deduplicated by normalised URL and filtered for relevance. This repository does not relicense third-party posts; the site aggregates public links and short summaries.

## Tech stack

- Static site generated with Node.js (Vite)
- Cloudflare Worker for the live hostname
- Ten-locale dictionaries and offline translation with Argos Translate and OpenCC
- Optional GitHub Pages mirror of the same content

## Auto-update

A headless GitHub Actions workflow runs at **23 minutes past every sixth hour UTC** (`23 */6 * * *`), plus a manual dispatch. The cycle is collect → rule-based curation → offline translation (no LLM / no AI quota) → apply → build → deploy. Invalid or untranslated items stay in a pending queue; the last good ingest remains on the site.

A monthly keepalive workflow (`7 8 1 * *`) keeps the Actions schedule from going stale. A separate workflow republishes the GitHub Pages mirror when site sources change.

## Languages

Simplified Chinese, Traditional Chinese, English, Japanese, Korean, Malay, Vietnamese, French, Spanish and German. The language switcher follows the browser when it can, and can be set from the page.
