---
title: "Server-Side Template Injection: Detection and Exploitation"
description: "A practical guide to spotting template injection across engines, escalating it to command execution, and hardening template rendering."
category: "web-application"
date: 2026-03-03
tags: ["ssti", "template-engine", "rce"]
featured: false
draft: false
---

Template engines exist to keep presentation separate from data. Server-side template injection is what happens when that separation collapses and user input is compiled as part of the template itself. What begins as a reflected string can end in remote code execution.

## Overview

Frameworks use templates to render HTML, emails, PDFs, and configuration files. Most engines accept variables as data and expressions as code. The vulnerability appears when an application concatenates user input into the template source before rendering, rather than passing it in as a value. The engine then evaluates the input as code, with whatever privileges the application holds.

The impact ranges from reading server-side objects to calling operating system commands. Even without direct output, error messages and rendered results often leak enough to confirm exploitation.

## How it works

Syntax varies by engine: Jinja2 and Twig use `{{7*7}}`, Freemarker uses `${7*7}`, ERB uses `<%= 7*7 %>`, and Tornado uses `{{7*7}}` plus `{% ... %}` for statements. A useful detection step is to send a polyglot such as `${{<%[%'"}}%\` and watch for a parser error that names the engine. A simple arithmetic probe is next: if `7*7` renders as `49`, the input is being evaluated rather than escaped.

Context matters. In a plaintext context the entire input becomes template source. In a code context the input is inserted inside an existing expression, so the attacker must first close the surrounding syntax — often with `}}` — before injecting new directives.

## Walkthrough

**ERB.** A product page accepted a `message` parameter and rendered it directly. Submitting `<%= 7*7 %>` returned `49`, confirming evaluation. Ruby's `system()` method then provided command execution:

```html
<%= system("id") %>
```

The same technique can delete files, read secrets, or establish a foothold, depending on the process privileges.

**Tornado in a code context.** A profile setting stored `user.name`, `user.first_name`, or `user.nickname` and later rendered it inside a template expression. Supplying `user.name}}{{7*7}}` produced `49` next to the displayed name, proving the breakout worked. Importing Python's `os` module and calling its `system()` method completed the chain:

```html
user.name}}{% import os %}{{ os.system('id') }}
```

The value was submitted through the profile-update request, URL-encoded, and executed the next time the comment page rendered.

**Freemarker.** Editing a product template with `${foobar}` produced an error naming Freemarker. The engine's `?new()` built-in can instantiate arbitrary Java classes that implement `TemplateModel`, including `freemarker.template.utility.Execute`:

```html
<#assign ex="freemarker.template.utility.Execute"?new()>${ ex("id") }
```

This is a documented dangerous feature rather than a memory-corruption bug; the template language is simply powerful enough to reach the runtime.

**Handlebars.** An unknown engine can be identified by feeding it a fuzz string and reading the resulting error. Handlebars exposes a known exploit chain, published by researcher Zombiehelp54, that abuses `{{#with}}` blocks and prototype access. The chain reaches a string's `constructor`, invokes `Function`, and eventually calls `require('child_process').exec()`. The payload is long, but the idea is compact: template helpers and object properties provide a path from the rendering context to Node.js internals. Blocking `require` alone is insufficient when the language can reach the constructor chain.

**Django information disclosure.** A template editor that accepts user-supplied templates can expose framework objects. Entering `{% debug %}` lists the context and available objects, including `settings`. The expression `{{ settings.SECRET_KEY }}` then prints the signing key, which can be used to forge sessions and signed data. The stolen value should be treated as a credential, not a curiosity.

## Detection and prevention

Template injection is prevented by architecture, not by filtering individual characters:

- Never concatenate user input into template source. Pass it as a variable and let the engine escape it.
- Prefer logic-less or sandboxed template engines, and restrict which classes, methods, and attributes templates may access.
- Render untrusted templates in a low-privileged, network-restricted sandbox with no access to application secrets.
- Keep secrets out of the template context; use a secret manager and inject only the values a template genuinely needs.
- Do not expose detailed parser errors to users, and monitor for arithmetic probes and template-syntax fuzzing.
- Remember that WAF rules are bypassable and that a single dangerous built-in, such as `?new()` or `constructor`, can defeat a blocklist.

## Key takeaways

A template is code. Once user input reaches the template compiler, the application has granted the engine permission to evaluate that input with server-side privileges. Context determines the syntax, the engine determines the escalation path, and the only reliable fix is to keep data and template source strictly separate.
