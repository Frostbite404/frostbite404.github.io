# Frostbite666 Portfolio

Personal security portfolio for Ayush Kumar Jha (Frostbite666). Built with Astro 5 and Markdown content collections.

## Commands

```bash
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
npm run preview  # preview the production build
```

Node 20 or newer is required.

## Structure

- `src/content/writeups/<category>/<slug>.md` - all notes and walkthroughs
- `src/content/writeups/cloud-security/`, `tryhackme/`, `ctf/`, `active-directory/`, `web-application/`, `car-hacking/` - published categories
- `src/content.config.ts` - frontmatter schema and allowed categories
- `src/data/categories.ts` - category names, descriptions, slugs
- `src/data/roadmap.ts` - in-progress lab tracks and outline progress
- `src/data/site.ts` - name, alias, socials, email, Web3Forms key
- `public/images/<category>/<slug>/` - images referenced from notes
- `public/resume.pdf` - downloadable resume
- `src/pages/` - pages and routes (`/`, `/work`, `/work/<category>`, `/labs`, `/labs/<track>`, `/rss.xml`)

## Adding a note or walkthrough

1. Create a Markdown file in the right category folder, for example `src/content/writeups/tryhackme/my-room-notes.md`.
2. Add frontmatter:

```yaml
---
title: "My room notes"
description: "One-sentence summary shown on cards and in search results."
category: "tryhackme"
date: 2026-12-16
tags: ["tryhackme", "active-directory"]
featured: false
draft: false
series: "goad-light"    # optional: links the note to a Lab track
seriesPart: 1           # optional: part number in the series
---
```

3. Allowed `category` values: `web-application`, `active-directory`, `cloud-security`, `tryhackme`, `ctf`, `car-hacking`.
4. Put images under `public/images/<category>/<slug>/` and reference them with `/images/<category>/<slug>/<file>.png`.
5. Use `draft: true` while a note is unfinished. Drafts stay out of listings and direct routes.
6. Run `npm run build` to verify the schema and routes.

### Series notes (GOAD Light, Cloud Security, CTF, TryHackMe)

- Set `series: "goad-light"` or `series: "cloud-security"` in the frontmatter to attach a published note to its Lab page. The note appears automatically in the Published notes list on `/labs/<series>`.
- Optionally set `seriesPart` to order the parts.
- Update the matching outline item in `src/data/roadmap.ts` by flipping `done` to `true` when a note is published.
- A future category can be added by extending the enum in `src/content.config.ts`, adding it to `src/data/categories.ts`, and adding an icon branch in `src/components/CategoryCard.astro`.

## Editing site details

- Socials, name, alias, email and description live in `src/data/site.ts`.
- If you add a real Web3Forms key to `web3formsKey`, the contact form appears on the home page. With no key, the site uses the email call to action.
- Replace `public/resume.pdf` to update the downloadable resume.

## Publishing checklist

- Replace any secrets, passwords, flags, API keys or client names with `<REDACTED>` before publishing a note.
- Run `npm run build`.
- Scan content for accidental secrets, for example: `grep -rniE 'password|secret|token|api[_-]?key|flag\{' src/content`
- General pages are served from `dist/`. The site URL is configured in `astro.config.mjs` for GitHub Pages (`https://frostbite404.github.io`); add a deploy workflow when the repository is created.
