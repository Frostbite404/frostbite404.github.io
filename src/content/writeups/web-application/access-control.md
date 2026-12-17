---
title: "Broken Access Control: IDOR and Privilege Escalation"
description: "A tour of broken authorization: exposed admin panels, client-controlled roles, URL and method bypasses, and IDOR chains that leak other users' data."
category: "web-application"
date: 2026-02-22
tags: ["access-control", "idor", "authz"]
featured: false
draft: false
---

Access control is the layer that decides whether an authenticated user may perform a given action on a given object. It is also the most frequently broken part of modern applications, because it must hold on every route, method, and workflow step. The labs here move from exposed admin panels to subtle IDOR and routing bypasses, each answering the same question incorrectly: who is allowed to do this?

## Overview

Authorization failures come in two directions. Vertical privilege escalation lets a low-privileged user reach administrative functionality. Horizontal privilege escalation, usually called IDOR (insecure direct object reference), lets a user access another user's data at the same privilege level. Both share a root cause: access is decided by something the client controls — a cookie, hidden field, URL path, method, or object identifier — instead of checking the principal against a server-side policy.

## How it works

### Hiding is not protecting

The weakest form of access control is obscurity. An admin panel listed in `robots.txt`, or a URL embedded in a JavaScript bundle, is protected only until someone reads the file. Unpredictable paths raise the cost of discovery but do not change the flaw: the endpoint performs no authorization check.

### Client-controlled roles

A more common mistake is storing privilege decisions in client-side state. A cookie such as `Admin=false` that the server trusts directly can be flipped to `Admin=true`. The same pattern appears when APIs accept more fields than the UI exposes: a profile form may show only an email field, but the handler will apply `"roleid": 2` if it appears in the JSON body. This is mass assignment — a missing allowlist on writable properties.

### Routing and method bypasses

Reverse proxies and front-end rules inspect the URL path or method, then forward to a back end that interprets the request differently. If the proxy blocks `/admin` but the back end honors `X-Original-URL`, a request to `/` with that header reaches the panel. Method confusion is analogous: a function guarded for `POST` may still accept `GET`. Referer checks are equally fragile, since the header is controlled by the requester.

### Horizontal IDOR

IDOR appears whenever an endpoint takes an object identifier and returns the corresponding object without verifying ownership. Predictable usernames or numeric IDs make this trivial; "unpredictable" IDs only help if they are never leaked. Leaks include author links on public posts, API responses, and redirect bodies. A particularly nasty variant returns a `302` to the home page while the body still contains the requested user's data, so a browser shows nothing unusual while a proxy shows everything. Some endpoints go further, disclosing a user's password directly.

## Walkthrough highlights

The exposed-panel case begins with `robots.txt`:

```http
GET /robots.txt HTTP/1.1
Host: LAB-ID.web-security-academy.net
```

The `Disallow` entry points at `/administrator-panel`, which loads without any authentication check. The unpredictable-URL variant hides the same path in page source, where a script builds the admin link client-side.

A role cookie can be rewritten in Burp's response interception, or simply edited before replaying the request:

```http
GET /admin HTTP/1.1
Host: LAB-ID.web-security-academy.net
Cookie: Admin=true; session=$SESSION
```

The profile-update version abuses the JSON parser instead. Adding a role field to the documented request body is enough:

```http
PATCH /my-account HTTP/1.1
Host: LAB-ID.web-security-academy.net
Content-Type: application/json
Cookie: session=$SESSION

{"email":"wiener@example.com","roleid":2}
```

For the front-end bypass, the real path stays at `/` while the header carries the protected route. Note that the query string must travel with the real request line for the delete action:

```http
GET /?username=carlos HTTP/1.1
Host: LAB-ID.web-security-academy.net
X-Original-URL: /admin/delete
Cookie: session=$SESSION
```

Method-based bypasses are equally small. Switching a blocked `POST` to `GET` moves the request outside the authorization rule while the handler still processes the parameters:

```http
GET /admin-roles?username=wiener&action=upgrade HTTP/1.1
Host: LAB-ID.web-security-academy.net
Cookie: session=$SESSION
```

Horizontal testing starts by changing the identifier on your own account page:

```http
GET /my-account?id=carlos HTTP/1.1
Host: LAB-ID.web-security-academy.net
Cookie: session=$SESSION
```

When the ID is unpredictable, the value can be harvested from a public author link and substituted. When the response redirects, inspect the body: it may still contain the victim's API key, which the lab accepts as the answer. A downloadable chat transcript with a sequential filename follows the same pattern:

```http
GET /download-transcript/1.txt HTTP/1.1
Host: LAB-ID.web-security-academy.net
Cookie: session=$SESSION
```

The transcript contains credentials that allow logging in as another user. Finally, multi-step workflows often check authorization on the first step only. Replaying the confirmation request from a non-admin session, with the target username swapped, completes the privileged action. The Referer variant is the same, except the request must carry an admin-looking `Referer`.

## Detection and prevention

- Enforce authorization server-side on every endpoint, method, and workflow step, using a deny-by-default policy tied to the authenticated principal.
- Never derive privilege from cookies, hidden fields, or client-supplied JSON. Allowlist writable fields and reject privileged properties such as `roleid`.
- Route all access checks through a single middleware or policy layer so front-end and back-end cannot disagree; normalize URLs and methods before authorization.
- Do not use `robots.txt` or client-side JavaScript to hide administrative functionality, and do not rely on Referer checks.
- For object access, verify ownership or tenancy on every read and write. Treat UUIDs as identifiers, not as authorization.
- Avoid leaking identifiers in redirect bodies, error pages, and public author links; return `403`/`404` consistently without sensitive payloads.
- Log authorization failures and monitor for sequences of denied requests that suggest enumeration.

## Key takeaways

- Obscurity and client-side state are not access control. The server must decide, every time.
- Identifiers can be predictable or leaked; neither property makes an endpoint safe on its own.
- Request routing creates a second interpretation layer, and attackers exploit the gap between proxy and back end.
- Authorization must cover the whole workflow, including confirmation steps and secondary methods that developers assume are unreachable.
