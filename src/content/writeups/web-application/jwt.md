---
title: "Attacking JWT Implementations"
description: "Why JWT vulnerabilities usually come from implementation choices, and how to test for missing signature checks, algorithm confusion, and weak secrets."
category: "web-application"
date: 2026-09-07
tags: ["jwt", "authentication", "crypto"]
featured: false
draft: false
---

JSON Web Tokens are compact, self-contained credentials used for authentication, session management, and access control. Attacks against them rarely break the underlying cryptography. Instead, they exploit implementation decisions: which algorithm the server trusts, whether the signature is checked at all, and how the signing key is managed. Because a forged token can carry any identity or role the application understands, a small verification flaw can compromise every account on the site.

## Overview

A JWT is three Base64URL-encoded segments separated by dots: a header, a payload, and a signature. The header describes the token type and signing algorithm. The payload carries claims such as `sub`, `role`, and `exp`. The signature binds the first two segments to a secret key.

The critical property is integrity, not confidentiality. Base64URL is an encoding, so anyone holding the token can read the claims. The signature exists so the server can detect modification. If the server skips verification, accepts an unexpected algorithm, or uses a guessable key, the attacker can rewrite the payload and produce a token the application believes was issued by itself.

The JWT specification only defines the claims format. In practice, tokens are implemented through JSON Web Signature (JWS) or JSON Web Encryption (JWE). JWS tokens are signed and readable; JWE tokens are encrypted. Most systems described as using JWTs are using JWS.

## How it works

A typical token contains a header like `{"alg":"HS256","typ":"JWT"}` and a payload like `{"sub":"wiener","role":"user"}`. With HS256, the signature is an HMAC over the encoded header and payload using a shared secret. The server recomputes the HMAC and compares it before trusting any claim.

The flexibility of the standards is where trouble starts. Implementations choose which algorithms to support, how to locate keys, and whether to honor header fields such as `kid`, `jku`, and `x5u`. A library can be robust and still be used insecurely. A few failure patterns account for many real findings.

## Walkthrough

### Accepting unsigned tokens

Some handlers inspect the `alg` header and, when it is `none`, treat the token as already verified. An attacker changes the header to `{"alg":"none","typ":"JWT"}`, rewrites `sub` to `administrator`, and removes the signature while leaving the trailing dot:

```http
GET /admin HTTP/1.1
Host: LAB-ID.web-security-academy.net
Cookie: session=$TOKEN
```

A token can be rebuilt without any signing library:

```python
import base64, json

def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

header = {"alg": "none", "typ": "JWT"}
payload = {"sub": "administrator", "role": "admin"}
token = b64url(json.dumps(header).encode()) + "." + b64url(json.dumps(payload).encode()) + "."
print(token)
```

Case variants such as `None` and `NONE` are worth trying because comparisons are sometimes case-sensitive. The root cause is allowing the token to select its own verification method.

### Brute-forcing a weak HMAC secret

HS256 uses a symmetric secret for both signing and verification. If that secret is a dictionary word, it can be recovered offline from a single valid token. Hashcat's JWT mode automates the process:

```bash
hashcat -m 16500 -a 0 token.txt /usr/share/wordlists/rockyou.txt
```

Once the secret is known, the attacker signs arbitrary claims and the server accepts them as genuine. There is no rate limit to slow an offline attack, so secret strength is the only meaningful defense. Keys derived from product names, environment names, or short passwords fall quickly.

### Algorithm confusion and key injection

A more subtle flaw appears when the server expects RSA (RS256) but accepts HMAC (HS256). If the verification code passes the RSA public key into the HMAC function, the attacker can sign a forged token using that public key as the HMAC secret. The public key is public, so the signature is trivial to produce. The fix is to pin the expected algorithm and never let the token choose between asymmetric and symmetric verification.

Header-driven key selection creates similar problems. A `kid` value that is concatenated into a file path can be manipulated to point at a known file, and a `jku` or `x5u` URL that the server fetches without restriction can direct it to an attacker-controlled key set. Even a correctly signed token is worthless if the server can be convinced to trust the attacker's key.

### Claim tampering

When signature verification is missing or bypassed, every claim becomes attacker-controlled. Common targets are `sub` for identity, `role` or `isAdmin` for authorization, `exp` for expiry, and `aud` or `iss` for trust boundaries. Test these values individually and observe whether authorization decisions change. A token that is accepted after its `exp` has passed is just as interesting as one with a modified `sub`.

## Detection and prevention

Pin the accepted algorithm server-side and reject `none` outright. Verify the signature before parsing or acting on any claim, and use a maintained library rather than custom verification. Keep symmetric and asymmetric keys separate, and never derive an HMAC secret from a public key. Treat `kid`, `jku`, and `x5u` as untrusted input: allowlist key locations, resolve `kid` against a fixed key store, and refuse remote key sets you do not control. Use long, random secrets stored in a KMS or secret manager, rotate them, and keep token lifetimes short. Validate `iss`, `aud`, `exp`, and `nbf`, and maintain a revocation strategy for logout and compromised accounts. Finally, avoid placing sensitive data in the payload, because it is readable by anyone who holds the token.

## Key takeaways

- JWTs provide integrity only when the signature is actually verified.
- Letting the token choose its algorithm enables `none` and confusion attacks.
- Weak HMAC secrets can be cracked offline; generate them randomly.
- Header fields that select keys are attack surface and need allowlists.
- Short lifetimes and strict claim validation limit the damage of a forged token.
