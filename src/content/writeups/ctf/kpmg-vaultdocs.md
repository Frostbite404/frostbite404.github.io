---
title: "VaultDocs: From a Document Viewer to Root"
description: "Notes on chaining an LFI in a PHP document portal with weak SSH credentials and a sudo tar misconfiguration."
category: "ctf"
date: 2026-12-16
tags: ["ctf", "lfi", "privilege-escalation"]
featured: false
draft: false
---

VaultDocs looked like a small web challenge: an internal documentation portal serving a handful of pages. It turned into a host compromise. The challenge gave two surfaces, a PHP-backed document viewer behind a reverse proxy and an SSH service, and the intended route ran from the first to the second. I went in assuming the flag would be on the web tier, which cost me some time.

## Context and first look

The portal loaded documents through a POST parameter named `page`, with values that looked like short relative names such as readme, about, contact, and changelog. That naming pattern is an invitation to test traversal. I confirmed the behavior with the classic target, reading the password file: the response returned full account entries, including a low-privilege local user. Both a directory-traversal path and a plain absolute path worked, which suggested the application was checking more than one file location.

The application source was readable through the same bug. That was the most valuable single step, because it showed exactly why the input was dangerous. The page value was concatenated into a path under the web root with no normalization or allow-list. If that path did not exist, a second branch checked the raw value as a standalone path. That fallback is what turned a relative traversal into arbitrary file read across the filesystem, limited only by the web server's user permissions.

## Finding the boundary

With arbitrary read as the web user, I pulled service configuration and the container's startup script. The startup script was the useful find: it wrote one flag into the unprivileged user's home and another into root's home, both mode 400 and owned by those accounts. That immediately explained why the LFI could not finish the job. The web process runs as its own unprivileged account, so files owned by the local user and root are simply not readable from PHP. I had to stop treating this as a file-read challenge and move to the host.

## Moving to the host

The startup script also confirmed that the unprivileged account existed and that SSH was configured for password authentication. Since I now knew a valid username, I tried a small password word list against the service with a standard SSH brute-force tool. The account had a weak default password, which I replaced with <REDACTED> in my notes. With that I had a shell and could read the user flag directly. The lesson here is not that brute force is subtle; it is that information disclosure compounds. The LFI gave me a username, the entrypoint gave me context, and each detail narrowed the next step.

## Privilege escalation

Once on the box as a normal user, the obvious first check was what commands the account could run with elevated privileges. `sudo -l` reported that the user could run the GNU tar binary as root without a password. That is a known unsafe delegation. GNU tar has options that execute commands during operation. One is a checkpoint action that runs a shell command at each checkpoint, and another streams archived members to a command. Because the binary runs as root under sudo, the command it spawns also runs as root.

The practical path was to invoke `sudo tar` over a file, enable a checkpoint, and point the checkpoint action at reading the root-only flag file. The archive itself was irrelevant; tar was simply the vehicle for the exec option. Reading the result gave the root-only value. I did not need a CVE or a payload — just a legitimate feature of the tool, misused through an over-broad sudo rule.

## Mistakes and pivots

My first instinct was to look for the flags on the web tier via LFI path guessing. That produced permission errors rather than content, and I should have read the startup script sooner to understand ownership. I also started by assuming only relative traversal mattered; the fallback branch meant absolute paths worked too, so testing both shapes early would have saved probing.

A smaller oddity: the root flag file contained a value that looked truncated because of how the startup script's shell default was written. It was worth noting the environment detail rather than assuming my read had failed.

## What I learned

An LFI's ceiling is defined by the process's privileges, not by the filesystem. Once the readable file set stops being useful, source disclosure and startup scripts still provide the map to the next layer. Chaining was the whole challenge: file read, account discovery, password auth, then local privilege escalation.

On the defensive side, the fixes are straightforward and layered. Validate document names against an allow-list, reject traversal and absolute paths, and render only known content. Disable SSH password authentication or at least avoid weak defaults. Never grant a full-featured archiver as root through sudo; if the workflow is real, wrap it in a restricted script.

## Key takeaways

- Test both traversal and absolute paths against file-inclusion parameters; a fallback branch can widen the bug.
- Read application source via the same bug to understand the exact control flow.
- LFI is limited by the web user's permissions; use source and startup files to find the route to higher privileges.
- Always enumerate sudo rights and inspect delegated binaries like tar, which have command-execution options.
- Failing closed at every boundary — path handling, SSH auth, and sudo delegation — breaks the chain rather than just one link.
