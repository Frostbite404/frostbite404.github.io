---
title: "OS Command Injection: Shell Metacharacters, Blind Signals and Safe Execution"
description: "Why passing request data to a system shell hands over the host, how separators and obfuscation defeat weak filters, and how to execute external programs safely."
category: "web-application"
date: 2026-12-15
tags: ["web-application","os-command-injection","blind-injection","rce"]
featured: false
draft: false
---

OS command injection is what happens when user input reaches a system shell as part of a command string. The application intends to run one program with one argument; the input supplies additional syntax, and the shell dutifully executes it. It is one of the shortest paths from a single HTTP request to arbitrary code execution, which is why the payoff is severe: shell access as the web user is usually enough to read application code, credential files, and environment variables, and often becomes a stepping stone into the rest of the network.

## Overview

Applications that shell out to a binary and pass a request value into its argument list create an injection point. Because the command is assembled as a string and interpreted by `/bin/sh` or `cmd.exe`, characters that are data in a filename or an address become instructions to the shell. A separator, a subshell, a pipe, or an output redirect can splice in a second command, and the second command runs with the application's privileges.

The issue is not merely "unvalidated input". String interpolation into shell syntax is an evaluation context, much like `eval` in a programming language. Even with decent validation, an application that builds shell strings is one decoding or quoting difference away from execution; the durable fix is to avoid the shell entirely.

## How it works

Consider a diagnostics feature that pings an address taken from the request. The backend builds `ping -c 3 <input>` and runs it through a shell. Feed it an address followed by a semicolon and a second command, and both run. Semicolons are only one option:

- `;` runs the next command regardless of the previous result, `&&` only on success, `||` only on failure.
- `|` pipes the first command's output into the next, and a trailing `&` backgrounds the preceding command.
- Backticks and `$(...)` perform command substitution, so their output is inserted into the surrounding command; quoting rules then decide whether it is evaluated or kept literal.
- On Windows, `&`, `&&`, `||`, and `|` behave the same way in `cmd.exe`, and PowerShell adds its own subexpression and call-operator syntax.

What makes this harder for defenders is how much surface exists for bypassing half-hearted filters. Spaces can be replaced with tabs, `${IFS}` (the shell's internal field separator), brace expansion, or redirection. A blacklist on common binaries can be sidestepped with quoting inside a word (`c'a't`, `c\at`), by invoking the binary through its full path, with equivalent tools (`head` or `tail` instead of `cat`), or by decoding an encoded string and piping it to a shell. None of this is clever: a blocklist of command names is a policy applied to one representation of a string the shell will reinterpret.

Output redirection deserves attention because it turns a blind bug into a visible one. When the application does not echo the command output, writing it into a path the web server can later serve — an upload directory, a static folder, a location referenced by a download handler — exposes it without any outbound connectivity. Combined with a traversal or file-read weakness, that turns a one-request injection into a usable shell.

## Testing approach

Blind injection returns nothing useful in the response, so testing is a chain of signals rather than a single query.

- **Direct reflection.** Try a benign command with recognisable output (`whoami`, `id`, a hostname lookup) in every parameter the request carries, including hidden fields, headers the feature consumes, and values inside JSON bodies.
- **Time delay.** When output is suppressed, inject a delay (`sleep`, `ping -c`, `timeout`, `Start-Sleep`) and compare against a baseline with the same request repeated several times. A consistent multi-second difference confirms execution; jitter on a shared host does not.
- **Out-of-band.** For environments that suppress both output and timing, a DNS or HTTP interaction to a unique OAST domain confirms whether commands run and whether egress is permitted. A DNS lookup with no matching HTTP request usually means the application tried to connect and outbound filtering blocked it — still proof of execution.
- **Exfiltration.** Once execution is confirmed, data can be carried out in a hostname or a query string and observed in logs for a domain you control.

```http
POST /stock-check HTTP/1.1
Host: <target>
Content-Type: application/x-www-form-urlencoded

storeId=1|<command>
```

Start from the least intrusive probe, escalate only as far as needed, and never run intrusive commands against a system you are not authorised to test.

## Detection and prevention

- **Never build shell strings.** Use APIs that take an executable and an argument list as separate values (`ProcessBuilder` with an array, `subprocess.run` with a list and `shell=False`, Node's `execFile`, Go's `exec.Command`). When no shell is involved, metacharacters are inert.
- **Validate what can be validated.** Prefer a strict allowlist of characters or a structured format check (an IP address, a hostname, an enum) over escaping. Reject unexpected input at the boundary rather than trying to neutralise it later.
- **Escaping is a secondary control.** If a shell string is unavoidable, quote each argument with the escaping function matching that exact platform and shell, and validate first. Escaping is fragile after concatenation; treat it as defence in depth, not the fix.
- **Avoid behaviour-changing arguments.** An argument starting with `-` can be parsed as a flag; use the `--` terminator or reject leading dashes, and keep a fixed list of permitted flags.
- **Run with least privilege.** Use a dedicated service account without sudo, a read-only root filesystem, no writable directories, and no cloud credentials or secrets in the environment. Container isolation and egress policy reduce the impact and make outbound exfiltration visible.
- **Monitor and alert.** Log commands and arguments with secrets redacted, watch for shell metacharacters in inputs, and alert on unexpected outbound DNS or HTTP traffic from application hosts.

## Key takeaways

- Command injection is an interpreter bug: request data becomes code because a shell parses the string.
- Separators, substitution, pipes, redirection, and obfuscation all exploit the same gap between intent and shell parsing.
- Blind injection is confirmed with time delays or out-of-band interactions, and redirection to a served path is an effective visible channel.
- The only reliable fix is executing programs through an argument-list API without a shell, backed by least privilege and egress monitoring for when that fails.
