---
title: "SSRF: Filter Bypass and Cloud Metadata Exploitation"
description: "How server-side request forgery turns URL parameters into internal network access, and why filter bypasses and cloud metadata endpoints raise the impact."
category: "web-application"
date: 2026-10-01
tags: ["ssrf", "filter-bypass", "cloud-metadata"]
featured: true
draft: false
---

Server-side request forgery (SSRF) occurs when an application fetches a resource whose address an attacker can influence. The danger is not the fetch itself but the position from which it happens: a server inside a trusted network, often able to reach hosts that the internet cannot. SSRF is common in incidental features such as stock checkers, URL previews, webhook testers, and PDF generators. This article walks through a URL parameter becoming internal access, weak-filter bypasses, and cloud metadata credential theft.

## Overview

Many applications take a URL, hostname, or path from user input and use it server-side. If that input is not validated against a strict destination policy, an attacker can point the request at loopback, private address ranges, or cloud infrastructure endpoints. When the response is returned to the attacker, the result is a fully informed SSRF: internal admin panels can be read directly. When only side effects or timing are visible, the bug is blind but still useful for network mapping.

The root cause is a trust inversion. The application assumes that a URL supplied by its own frontend is safe, while the server-side HTTP client has far broader network reach than the browser. Filters often inspect strings rather than the destination the client will actually connect to, leaving room for parser differences and redirect chains.

## How it works

A stock-check feature on `https://LAB-ID.web-security-academy.net` sends the product identifier to the backend inside a `stockApi` parameter. The backend parses that value as a URL and performs the request. Replacing the value with `http://127.0.0.1/` makes the server call itself, producing content that the external client cannot request directly. The vulnerability is that the server accepts an arbitrary destination and returns the result.

Filters usually take one of two forms: a blacklist that rejects known-bad strings, or an allowlist that requires a trusted hostname. Both can fail when validation and the request client disagree about how a URL is composed.

## Walkthrough

### Bypassing a filter through open redirection

Suppose the `stockApi` parameter refuses direct requests to internal hosts, but the application exposes a product navigation endpoint:

```http
GET /product/nextProduct?currentProductId=2&path=/product?productId=3 HTTP/2
Host: LAB-ID.web-security-academy.net
```

The `path` value is reflected into the `Location` header of a `302` response. That is an open redirect. Pointing `path` at an internal address makes the stock checker request a trusted same-origin URL, and the backend then follows the redirect to its real destination:

```http
POST /stock HTTP/2
Host: LAB-ID.web-security-academy.net
Content-Type: application/x-www-form-urlencoded

stockApi=/product/nextProduct?path=http://192.168.0.10:8080/admin
```

The internal host was found by observing that most addresses returned an error while one returned a `200` with the admin interface. The delete action follows the same pattern:

```http
stockApi=/product/nextProduct?path=http://192.168.0.10:8080/admin/delete?username=carlos
```

The redirect defeats the filter because the first hop is legitimate and the target is not validated. If the client follows redirects, every hop must face the same policy.

### Shortening and encoding under filters

Blacklist bypasses frequently rely on alternative representations of the same destination. `http://127.1/` is a valid shorthand for `127.0.0.1` and often slips past a filter that only blocks the long form. Keywords can be obfuscated as well: `/admin` blocked as a plain string can be replaced with `/ad%6din`, and a value that is decoded twice can be double-encoded, so `%61` becomes `%2561` before it reaches the comparison.

Allowlist filters that check the hostname by substring are vulnerable to parser confusion. The classic form places credentials or a fragment before the trusted host:

```http
stockApi=http://localhost:80%2523@stock.example.com/admin/
```

Depending on how the URL is decoded and split, the validator may see `stock.example.com` while the request client connects to `localhost`. URL user-info, backslashes, encoded delimiters, trailing dots, and DNS rebinding are all variants of the same lesson: validate the resolved destination, not the text.

### Blind SSRF

A blind SSRF returns no response body, but the backend still makes the request. Out-of-band application security testing (OAST) is the most reliable detection method: generate a unique domain with Burp Collaborator or interactsh, submit it in every URL-like input, and watch for DNS and HTTP interactions. A DNS lookup without an HTTP request usually means the application attempted a connection but egress filtering blocked it, which still confirms SSRF.

Headers are worthwhile targets because analytics and link-preview services often fetch URLs found in `Referer`. Changing `Referer` to a Collaborator domain can trigger an asynchronous request without touching visible parameters. In one lab, a reporting feature converted HTML into a PDF and fetched an iframe source server-side, exposing a local service at `http://localhost:6566/secret` through the generated document.

### Reaching cloud metadata

The highest-impact target is often the instance metadata service, reachable at the link-local address `169.254.169.254`. On AWS, `http://169.254.169.254/latest/meta-data/iam/security-credentials/` lists instance roles, and appending a role name returns temporary access keys. Azure exposes instance data under the same address with a required `Metadata: true` header, while GCP uses `metadata.google.internal` with `Metadata-Flavor: Google`. A successful SSRF can therefore harvest cloud credentials even when no internal web application is reachable. Modern environments should require IMDSv2, which needs a session token obtained through a `PUT` request, and should set the metadata hop limit to one so containers cannot reach it. Those controls reduce the payoff of SSRF but do not fix the underlying bug.

## Detection and prevention

Treat every URL-shaped input as untrusted. Prefer a strict allowlist of hosts, ports, and schemes; resolve the hostname and reject loopback, private, link-local, and reserved ranges; and re-validate after every redirect, or disable redirect following entirely. Enforce outbound network policy so application servers cannot reach internal management interfaces. Harden metadata services with IMDSv2, hop limits, and workload identity. Finally, monitor egress for unexpected destinations, because SSRF often manifests as the server talking to places it never talked to before.

## Key takeaways

- SSRF is a destination-validation bug, not a string-matching problem.
- Open redirects let attackers launder a request through a trusted origin.
- Blind SSRF is detected with OAST and can still expose internal services and credentials.
- Cloud metadata is the highest-value target in modern environments; IMDSv2 and egress filtering materially reduce impact.
