---
title: "Path Traversal: Reading Outside the Intended Directory"
description: "How user-controlled filenames escape their base directory, why string filters keep failing, and how canonicalisation plus allowlisting closes the gap."
category: "web-application"
date: 2026-12-15
tags: ["web-application","path-traversal","file-read","input-validation"]
featured: false
draft: false
---

A path traversal flaw exists wherever a filename, document identifier, or asset path from a request is joined onto a filesystem path without verification. The application believes it is serving one item from a fixed folder; the attacker makes it serve anything the process can reach. This writeup covers why concatenation is dangerous, how filters are bypassed, how to test, and how to serve files safely.

## Overview

File-serving code usually looks harmless: a parameter arrives, a base directory is prepended, and a filesystem API reads the result. Nothing checks that the final path is still inside the base directory, so `<base-dir>/` plus `../../../somewhere` becomes a path outside the intended tree, and the caller receives whatever the web server's account can read.

What makes the class worth studying is the range of consequences from one unvalidated string. Read access exposes application source, configuration files holding database passwords and private keys. If the same parameter drives writes, uploads, deletes, or renames, an attacker can overwrite configuration, drop a script into a served directory, or destroy data. It also pairs well with other flaws: reading a `.git` directory or an environment file can turn a medium finding into full compromise.

## How it works

Take a media endpoint that renders `<img src="/media?file=photo.png">`. The handler appends the `file` parameter to a directory such as `<base-dir>`, producing `<base-dir>/photo.png`. Now supply a value containing `../`, the parent reference understood by every mainstream filesystem. Three such climbs leave most web roots, so `<base-dir>/../../../etc/<file>` resolves to `<file>`. It does not matter whether the target is inside the web root — traversal walks the whole filesystem the process can see.

That is the whole trick, and it explains why string-based defences are fragile. Applications block the literal `../`, so attackers choose a representation the check misses:

- **Absolute paths.** If the blocklist only looks for `../`, a value beginning with `/` replaces the base directory outright rather than climbing out of it. Some path-joining APIs discard the base when the argument is absolute, which makes this variant especially reliable.
- **Nested sequences.** A filter that deletes `../` from `....//` leaves `../` behind, because the deletion consumes the middle of the string and recreates the very sequence it was trying to remove. The same applies to `....\/` and similar nesting.
- **Encoding.** Validation runs on a decoded string while the filesystem call runs on whatever survives upstream processing. Where a proxy strips traversal markers first, percent-encoded (`%2e%2e%2f`) or double-encoded (`%252e%252e%252f`) forms can pass untouched and be decoded afterwards; overlong UTF-8 encodings have historically fooled naive decoders on legacy stacks.
- **Prefix and suffix requirements.** A check that the value starts with the expected folder is satisfied by `<base-dir>/../../../etc/<file>`; the base directory appears at the front, and the climb happens after it. A check that the value ends in `.png` can be defeated by a null byte on runtimes that treat the string as C-style terminated, truncating the name before the terminator. That last one is rare in modern runtimes but still reappears in older parsers.

The recurring theme is that validation and filesystem access disagree about which string they see: separator normalisation, URL decoding, Unicode folding, and symlink resolution happen in between, and each can turn a "safe" input into a traversal.

## Testing approach

Look for parameters that reference files: image and attachment loaders, download endpoints, invoice and report generators, export paths, theme or language selectors, and PDF or screenshot features. Include parameters absent from the HTML, since hidden or JSON-only fields are often validated less carefully.

Send a baseline request, record the response size and status, then vary the parameter through a small probe set: plain traversal, an absolute path, encoded and double-encoded variants, and a value with any required prefix or suffix preserved. A probe that reads a file the application serves from another folder is a clean confirmation — it proves traversal without touching a privileged file.

```http
GET /media?file=<base-dir>/../../../<known-file> HTTP/1.1
Host: <target>
```

Response differences matter more than error text: a `200` of unexpected length, a changed content type, or leading text from a configuration file is enough. Test multipart `filename` fields too, since many servers sanitise query strings but not upload metadata. If the parameter also feeds a write, verify with a harmless name in a temp folder rather than overwriting anything.

## Detection and prevention

The strongest control is to avoid the pattern entirely. Do not build a filesystem path from request input: look the value up in a table, map it to an index, or store files under generated identifiers resolved through a whitelist. A media endpoint that accepts `id=42` and reads from a fixed mapping cannot be traversed.

When input must influence a path, layer these controls:

- **Canonicalise, then compare.** Resolve the final path with a platform API (`getCanonicalPath()`, `Path.resolve()`, `realpath()`, `filepath.Clean()`), then assert the result is still inside the base directory. Compare after appending a separator to the base so `<base-dir>` cannot prefix-match a sibling like `<base-dir>-private`.
- **Allowlist over blocklist.** Prefer a list of permitted filenames or an extension-and-character allowlist over rejecting `../`. Reject null bytes, control characters, backslashes on Windows, and alternate separators before any decoding or normalisation step.
- **Validate once, at the right moment.** Decode and normalise before validating, and ensure no second decode happens downstream; if two components both decode, the validator checks a string the filesystem will never see.
- **Resolve symlinks.** A canonical path inside the tree can still point outside it through a symlink, so the containment check must happen after resolution.
- **Limit the blast radius.** Serve files with a low-privilege account, mount storage read-only where possible, keep secrets out of the web root, and separate tenants into distinct directories.
- **Watch for the pattern.** Alert on encoded traversal sequences, `%00`, and repeated failed asset requests; WAF rules help as a supplement, not a fix.

## Key takeaways

- Concatenating request input onto a directory is the root cause; every representation bypass is a symptom of that design.
- Absolute paths, nested sequences, encoding, prefix/suffix checks, and null bytes are all the same bug seen from different angles.
- Validate the canonicalised path after resolution and confirm it stays inside the base directory — string matching is not containment.
- The safest file-serving code never touches a user-supplied path at all; it resolves an identifier through an allowlist.
