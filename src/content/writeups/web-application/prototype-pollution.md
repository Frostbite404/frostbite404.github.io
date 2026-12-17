---
title: "Prototype Pollution: From Source to Gadget"
description: "How JavaScript prototype pollution works, where attacker-controlled keys enter the object graph, and how gadgets turn it into XSS or code execution."
category: "web-application"
date: 2026-09-29
tags: ["prototype-pollution", "javascript", "xss"]
featured: false
draft: false
---

Prototype pollution is a JavaScript vulnerability in which attacker-controlled input adds properties to a shared prototype, usually `Object.prototype`. Every ordinary object inherits from that prototype, so a single polluted key can change how unrelated parts of an application behave. The injected property may never be read; impact appears when the application or a library later uses it in a dangerous operation. That link between an attacker-controlled key and a dangerous operation is the gadget, and it is what turns prototype pollution into DOM XSS or remote code execution.

## Overview

JavaScript objects are collections of key-value pairs. Properties can hold data or functions, and they are read with dot or bracket notation:

```js
const user = {
  username: "wiener",
  userId: 1234,
  isAdmin: false,
};

console.log(user.username); // "wiener"
console.log(user["isAdmin"]); // false
```

Every object is linked to another object called its prototype. Built-in constructors provide defaults such as `String.prototype` and `Object.prototype`. Property lookup follows the prototype chain: if an object does not have its own property with a given name, JavaScript walks up the chain until it finds one. This inheritance is convenient, but it also means that a property added to `Object.prototype` becomes visible to almost every object in the runtime, unless an object defines its own value for that key.

## How it works

Prototype pollution needs two ingredients: a source that lets the attacker control a key, and a merge or assignment path that treats special keys like `__proto__` as normal data. A naive deep-merge function demonstrates the pattern:

```js
function merge(target, source) {
  for (const key in source) {
    if (typeof source[key] === "object" && source[key] !== null) {
      target[key] = target[key] || {};
      merge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
}
```

When `key` is `__proto__`, `target[key]` returns the prototype object. The recursive call then writes attacker properties directly onto that shared object instead of onto the intended target. A URL such as `https://vulnerable.example/?__proto__[isAdmin]=true` becomes dangerous when a query-string parser produces a `__proto__` key and the result is merged into a configuration object. The application may not use `isAdmin` at all, but every object now inherits it.

JSON input behaves similarly. `JSON.parse('{"__proto__":{"isAdmin":true}}')` creates an object with an own `__proto__` property, unlike an object literal where `__proto__` sets the prototype. If that parsed object is later merged without key filtering, the pollution happens during the merge. This is why passing parsed JSON through a generic merge utility is such a common source.

## Sources, sinks, and gadgets

Common sources are the query string, fragment identifier, JSON bodies, and web messages. The source only gives the attacker control. A sink is a function or DOM operation that executes or interprets the polluted value, such as assigning to `innerHTML`, setting a script URL, passing a string to `eval()` or `setTimeout()`, or using a property as a command-line option.

A gadget is the bridge. It must be a property that the application reads from an object without defining it locally, and it must be used unsafely. Because the property is inherited from the polluted prototype, the application may believe it is a trusted default. This is also why `Object.create(null)` and own-property checks are useful defenses: an object with no prototype cannot inherit the attacker's property, and a locally defined property shadows any polluted version.

## Walkthrough

Client-side testing starts with identifying the source. Browser extensions such as DOM Invader can scan query strings and fragments, confirm that a key reaches `Object.prototype`, and search loaded scripts for gadgets automatically. The manual approach is instructive. First, find a property that the page or a library reads and that might flow into a sink. Then pause the relevant script with a `debugger` statement and install a temporary getter:

```js
Object.defineProperty(Object.prototype, "hitCallback", {
  get() {
    console.trace();
    return "polluted";
  },
});
```

Continue execution and watch the console. If a stack trace appears, the property was read somewhere in the application. Step through the code to see whether the value reaches a sink. In a typical DOM XSS lab, the search page merges URL parameters into an analytics configuration, and the `hitCallback` property is later invoked as a function. Supplying a JavaScript payload through the prototype chain executes it:

```http
GET /?__proto__[hitCallback]=alert(document.cookie) HTTP/1.1
Host: LAB-ID.web-security-academy.net
```

The payload runs because the application calls a callback that it believes came from its own configuration. No reflected script tag is needed, which is why prototype pollution can bypass filters that only look for HTML injection.

Server-side JavaScript has a higher ceiling. A Node.js service that deep-merges a JSON request body may pollute `Object.prototype` inside the process. If a library later reads an inherited option such as a shell path, an environment value, or a template setting, the attacker may be able to influence command execution. The exact gadget depends on the dependencies and the code paths that use them, but the pattern is the same: control a key, find a consumer, and reach a dangerous primitive.

## Detection and prevention

Do not deep-merge untrusted objects into application state. Parse input into a schema, copy known fields explicitly, and reject `__proto__`, `constructor`, and `prototype` keys at every depth. Prefer `Object.create(null)` for dictionaries and use `Object.hasOwn()` before reading configuration values. Freezing `Object.prototype` is a useful defense-in-depth measure, and Node.js can be started with `--disable-proto=throw` to reject `__proto__` access. Keep merge libraries and client-side dependencies patched, since prototype pollution fixes are regularly shipped as security updates. On the client, avoid `eval`, string-based timers, and unchecked `innerHTML` assignments, and deploy a Content Security Policy that limits the damage of any script execution that does occur.

## Key takeaways

- Prototype pollution is about inherited properties, not just modified objects.
- A source alone is low impact; a gadget is what makes it exploitable.
- URL parameters, JSON bodies, and web messages are the usual entry points.
- Client-side gadgets lead to DOM XSS; server-side gadgets can reach command execution.
- Reject dangerous keys, use null-prototype objects, and keep dependencies patched.
