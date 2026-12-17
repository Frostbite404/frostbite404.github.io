---
title: "Locks of Confusion: A Weak Keyspace and a CAPTCHA in the Way"
description: "Lessons from a challenge that combined hidden archive paths, a pixel-analysis CAPTCHA bypass, and Debian weak SSH keys (CVE-2008-0166)."
category: "ctf"
date: 2026-12-16
tags: ["ctf", "weak-keys", "captcha"]
featured: false
draft: false
---

This challenge was a layered scavenger hunt with a cryptographic core. The story was about an old database replica migrated to new hardware where some key had been "decided long before it was ever generated". That phrasing is a heavy hint: the key was not merely old, it came from a time when randomness on the platform was predictable. I spent most of the challenge finding the right artifacts and then matching a key to a public key.

## Context and reconnaissance

The target was a small web portal with a ticket system and an archive area. The first useful stop was the usual robots file, which listed disallowed paths including a README under an archive keyspace directory. That README path was worth requesting even though robots said not to. A ticket page also contained HTML comments referencing two archives left over from an incident cleanup, one a provisioning bundle and one a keyspace mirror. Those comments are a reminder that production HTML comments are a disclosure channel.

I wrote down the two archive paths and tried to fetch them, but archive access was gated. Any archive request returned a forbidden response telling me to complete an access check first.

## Getting past the access check

The check page showed a network-diagram image with several nodes and asked me to click a specific node. It issued a nonce that fed a verification endpoint and, on success, set a session that unlocked the archive path. Doing it by hand was slow because the verification expired quickly and I wanted to pull several files, so I automated it.

The tempting shortcut was to brute-force coordinates on a grid across the image. A better approach was to treat the image as data: load it, threshold on the colour of the node circles, label connected components, and compute the centroid of each blob. Then I could try small offsets around each centroid until the endpoint accepted one. Testing a handful of candidate points was far more reliable than blind scanning. One detail that mattered was re-verifying whenever the session expired.

## The cryptographic core

With access confirmed I downloaded two archives: a provisioning bundle with restore notes, logs, and a public key, and a keyspace archive with a few hundred candidate private keys.

The provisioning log recorded an old Debian release, an old OpenSSL package, and an old OpenSSH server. That combination points at CVE-2008-0166, the Debian predictable-randomness bug. In that period Debian's OpenSSL was patched in a way that reduced the entropy available to the PRNG to a tiny set of seeds, so SSH keys generated on affected systems came from a small, enumerable keyspace.

The keyspace archive held candidate keys generated from that weak space, and the provisioning bundle held the target account's public key in an authorized keys file. The matching step was mechanical: load each candidate private key, derive its public key, and compare that with the target public key. One candidate matched. That gave me a valid private key for a service account.

## From key to backup

The keyspace README described a second twist: a backup zip was protected with a password derived from the matched private key's body — the base64 block between the header and footer, stripped and truncated to a fixed length. Deriving a password from key material is a poor practice, because anyone who obtains the key obtains the password. But here it was the final link: match the key, derive the password, decrypt the backup, read the flag inside.

I did try the matched key against the exposed SSH service first, expecting to find the flag on the host. That host was a minimal jailed filesystem with no flag, so the SSH step was a side path. The README's backup location was the real destination, and I had to re-run verification to fetch it.

## Mistakes and pivots

Two things cost time. First, I started with the image-signature verification by blind coordinate scanning before switching to colour segmentation; the automated grid worked but was fragile. Second, I chased SSH access as though it were the goal, when the intended chain went straight from key matching to backup decryption. Reading the archive README fully before acting would have told me where the flag lived. I also initially requested only the paths seen in robots and missed the HTML-comment archives until I inspected the ticket page markup.

## What I learned

This challenge was a good tour of how small disclosures chain: a robots entry, a code comment, and a provisioning log each look harmless alone and together describe the whole system. The cryptographic lesson is concrete: weak randomness makes key recovery an enumeration problem, and keys that survive a migration remain compromised no matter how new the hardware is. Key rotation during migration is not bureaucracy.

The CAPTCHA lesson is simpler: an image challenge is an access-control check, so if the answer is derivable from pixels it is not a control at all. And a password derived from a secret is only as strong as access to that secret.

## Key takeaways

- Old Debian OpenSSL versions imply CVE-2008-0166: treat any SSH key created in the affected window as compromised and enumerate the keyspace.
- Information disclosures in robots files and HTML comments can define the entire attack path.
- Automating an image check is often easiest with colour segmentation and centroids, not coordinate brute force.
- Re-verify expired challenge sessions; plan for short-lived state.
- Never derive archive or account passwords from private key material, and rotate keys during infrastructure migrations.
