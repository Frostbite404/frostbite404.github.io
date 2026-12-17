---
title: "Web Cache Deception: When Private Pages Become Shared Cache Entries"
description: "How disagreements between application routing and edge cache rules let a victim's authenticated response be stored under a public URL for someone else to read."
category: "web-application"
date: 2026-12-15
tags: ["web-application","web-cache-deception","cdn"]
featured: false
draft: false
---

A shared cache sits between visitors and the origin, keeps popular responses close, and serves them without troubling the application. Web cache deception (WCD) turns that convenience into a confidentiality flaw: instead of storing attacker-controlled content, the cache is tricked into keeping a victim's private response where anyone can fetch it.

## Overview

WCD needs three conditions: a response contains user-specific data, a shared cache decides it may be stored, and the cache key is not tied to the user who generated it. The attacker injects nothing and does not poison other visitors. They need one authenticated victim to request a carefully chosen URL, then they read what the cache retained.

This is the mirror image of cache poisoning. Poisoning writes attacker content into a shared cache entry consumed by other users; deception writes a victim's content into a shared entry consumed by the attacker. Both stem from a mismatch between the cache's model of a request and the origin's, but here the property under attack is privacy rather than integrity.

Impact depends on the page: names, addresses, order histories, saved payment methods, API keys, or session and anti-CSRF tokens. A leaked token can become full account takeover, while personal data exposure brings regulatory and reputational costs. Attacks are usually opportunistic and time-bound, lasting until the cached entry expires or is evicted.

## How it works

A cache decides two things per request: whether the response may be stored, and under what key. If the key omits cookies, authentication headers, and user identity, every visitor shares the same stored copy. CDNs also classify cacheability by path rules, often treating URLs ending in `.css`, `.js`, `.png`, or another static extension as public assets, or honouring `Cache-Control: public` from the origin.

The bug appears when application and cache interpret the same URL differently. An origin framework might match a route by prefix and ignore trailing segments, returning the authenticated account page for `/account/profile/avatar.png`; an edge cache sees the image suffix and stores the result as a static resource. The origin produced a private response, but the cache classified the URL as public.

Another variant relies on delimiters rather than a plain extension. Path parameters such as `;` or encoded separators such as `%2f` can make the cache read one path while the application routes another. Normalisation compounds this: some layers collapse dot-segments, duplicate slashes, or percent-encoded characters before matching, while others use the raw URI. Where the origin tolerates extra path suffixes, those differences produce a cacheable URL that returns dynamic content.

Cache-control gaps make this worse. Responses missing `Cache-Control: private` or `no-store` may be cached by default, especially when a CDN rule overrides origin headers or applies an expiry to everything. A user-specific response marked `Cache-Control: public` is effectively asking for this bug.

## Delivery and confirmation

WCD is not a blind request forgery. The attacker does not control the victim's cookies; the victim must be authenticated when the crafted URL is fetched. Delivery may use a message, embedded resource, or redirect, so the attack often depends on a convincing pretext. Some scenarios need only that the victim opens a page containing the resource.

Testing starts by mapping the caching layer. Send a unique URL twice, compare hit and miss behaviour, and read headers such as `X-Cache`, `Age`, or CDN equivalents. Note which path patterns and extensions are cached, whether query strings affect the key, and what `Vary` lists. Cache-busters help while mapping, but they change the URL; when testing a candidate deception path, request exactly the path a victim would use.

Next, identify endpoints whose responses include user-specific data: account overviews, settings, orders, or anything behind a login. Compare the base route with the same route plus a static extension. If both return the same private body, the application is ignoring the suffix and the URL is a candidate. If a plain extension is rejected, try delimiter and encoding variations while respecting the target's rules of engagement.

Confirmation requires two identities. Using a test account, request the candidate URL while authenticated, then re-request it from a clean session or a second account and inspect whether the first account's distinctive value appears. A cache hit header alone is not proof; the body must contain the victim's data, not a generic or reflected value. Repeat with a fresh path or TTL so an earlier request has not primed the cache, and ensure browser caching or a local proxy is not masking the result. Use test accounts and staging, or obtain written permission, and never collect real user data.

## Detection and prevention

Prevent WCD by making origin and cache agree on what a URL means, and never allow user-specific responses into shared storage:

- Make authenticated responses `Cache-Control: private, no-store` by default. State this on every account, API, and session-bound route; a CDN rule must not override it.
- Configure the edge with an allowlist of known static prefixes or extensions, and bypass caching for application routes. Extension-only matching is a liability where dynamic pages share the namespace.
- Normalise paths consistently at both layers: handle encoded separators, path parameters, dot-segments, and duplicate slashes alike, and reject ambiguous requests rather than routing them silently.
- In the application, return 404 or 400 for unexpected trailing segments. Avoid prefix routing that treats a route and its unknown child paths as equivalent.
- If per-user caching is required, key on the authenticated identity and `Vary` on appropriate headers. `Vary: Cookie` or `Vary: Authorization` adds defense in depth but is no substitute for `private` on sensitive responses.
- Audit cache configuration after deploys and CDN changes. Detect dynamic routes cached under static-looking paths through log analysis and periodic two-account tests.
- If exposure is found, purge affected entries and rotate any tokens or session identifiers that may have been stored.

## Key takeaways

Web cache deception is a privacy bug created by disagreement between routing and caching, not by a payload. The victim authenticates, and the cache stores the response under a URL the attacker can later request. Test with two accounts and verify real user-specific data rather than trusting a cache header. The durable fix is a default-deny cache policy: only known static content is shared, dynamic content is always private, and edge and origin normalise paths the same way.
