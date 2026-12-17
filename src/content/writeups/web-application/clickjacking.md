---
title: "Clickjacking: Framing, Overlays, and the Limits of Frame Busting"
description: "How UI redressing hides click targets inside opaque iframes, why frame busting is only a speed bump, and how to lock pages down with frame-ancestors."
category: "web-application"
date: 2026-12-15
tags: ["web-application","clickjacking","ui-redressing","browser-security"]
featured: false
draft: false
---

Clickjacking is often summarised as tricking a user into clicking something they did not mean to click. A more workable definition: browsers allow a third-party page to be embedded inside an `<iframe>` and route pointer events to the framed document, so an attacker can place that frame invisibly over a decoy interface. The victim believes they are interacting with one page while the click lands in another, usually one they are already logged into.

## Overview

Three conditions make an application exploitable. The target page must be frameable: no `X-Frame-Options` header and no `Content-Security-Policy: frame-ancestors` directive excluding the attacker's origin. A useful action must be reachable in one or two pointer clicks, with no keyboard-only confirmation, re-authentication prompt, or out-of-band step. And the action must be worth doing as the victim: a state change, an email update, an account deletion, a payment authorisation, or an OAuth consent grant.

Confusion with the same-origin policy is common. That policy limits what a script may *read* from another origin; it says nothing about framing, which is a rendering feature allowed by default. Clickjacking is also not CSRF. CSRF abuses automatic credential attachment for a request the attacker constructs, while clickjacking abuses the user's own click in a page they are viewing. A fully CSRF-hardened application can still be clickjackable.

## How it works

The classic construction is two stacked layers. The bottom layer is attacker markup: a headline and a button. The top layer is the victim site in a large, nearly transparent iframe, so the layout looks plausible but the framed origin is hidden:

```html
<style>
  iframe { position: absolute; top: 0; left: 0; border: 0;
           width: 100%; height: 900px; opacity: 0.0001; }
  .decoy { position: absolute; top: 320px; left: 120px; }
</style>
<button class="decoy">Claim your reward</button>
<iframe src="https://<target>/account/delete"></iframe>
```

The user aims at the decoy, but hit testing targets the framed button beneath it. Success is geometric: offsets, dimensions, and `position` values are tuned until the framed control sits under the decoy. Scroll position matters as much as layout, so attackers either size the frame to avoid scrolling or pin the inner document to a known position.

No credentials are phished here. The victim is already authenticated in the framed origin and the click is theirs, so a correctly generated CSRF token carried inside the framed form is satisfied by construction.

## Representative techniques

**Token-protected actions still fall.** A CSRF token lives inside the framed page, so the browser submits it with the form. The attacker never needs to learn its value.

**Prefilling reduces the flow to one click.** Applications that accept form initial values from a URL or query parameter let an attacker collapse the interaction to a single submit. Fewer steps means a higher success rate and less chance the victim notices they typed nothing.

**Multi-step flows.** Where a settings page leads to a confirmation page, an attacker can stack two decoys and reposition the frame between clicks so the second decoy aligns with the confirmation control.

**Frame busting is not a defence.** A page may try to escape its frame with a script that checks `window.top !== window.self` and navigates the top-level window. Wrapping the iframe in a `sandbox` attribute carrying only `allow-forms` blocks that navigation while the framed form still renders and submits. Client-side checks can also be suppressed by omitting script permission from the sandbox. Only server-set headers enforce a frame restriction reliably.

**Click to script execution.** Where a framed page has an input-driven client-side injection flaw, an overlay can prefill the injection point and drive submission with the victim's click, escalating a UI redressing bug into script execution.

## Testing approach

Start with the headers. Record `X-Frame-Options`, `frame-ancestors`, and any report-only or `report-uri` variants for every interesting page, not just the home page: restrictive headers are often applied to some routes and forgotten on newer features. Follow redirects and confirm that the page actually being framed is the one that sets the header.

Then confirm exploitability rather than assuming it. Build a local page that frames the candidate URL and exercise actions that change account state, grant permissions, or move money. Measure the target control's position inside the frame with developer tools so the overlay can be placed precisely. Watch for cookie blockers: a `SameSite=Strict` cookie is not sent in a cross-site frame, which can make the framed page look inert, so verify the frame is genuinely authenticated.

Test the bypasses too. If a JavaScript frame buster ships, read it and try `sandbox` attribute permutations. Treat `X-Frame-Options: ALLOW-FROM` as unreliable, since browser support is effectively non-existent, and check for `frame-ancestors` values broader than intended.

## Detection and prevention

Send `Content-Security-Policy: frame-ancestors` on every HTML response that should not be framed. `'none'` is the default recommendation for authenticated areas; `'self'` if first-party framing is genuinely required; a short explicit origin allowlist otherwise. This directive overrides `X-Frame-Options` in modern browsers, supports report-only rollout and a violation reporting endpoint, and avoids the messy `ALLOW-FROM` syntax. Keep `X-Frame-Options: DENY` or `SAMEORIGIN` alongside it so older engines still get a valid signal.

Everything else is secondary:

- Never rely on JavaScript frame busters or client-side `window.top` checks; they are trivially bypassed through sandboxing.
- Apply the header application-wide through middleware, including error pages, server-rendered HTML from API routes, and third-party components, so coverage does not drift.
- Add `SameSite=Lax` or `Strict` to session cookies, and require recent authentication for sensitive changes.
- Insert an interstitial confirmation for destructive or privilege-changing actions, especially those that are otherwise one click away.
- Keep CSRF defences in place: a CSRF token alone does not mitigate clickjacking, but together they cover different attack paths.
- Monitor CSP violation reports and alert on unexpected framing of authenticated routes.

## Key takeaways

- Clickjacking exploits rendering, not credential handling: browsers allow framing, and pointer events follow the frame.
- CSRF tokens do not help, and never did; the token sits inside the frame the attacker is borrowing.
- Client-side escape scripts are weaker than server headers in every respect, and sandbox attributes can defeat them.
- `frame-ancestors` plus `X-Frame-Options`, applied uniformly, is the fix; the rest is hardening.
