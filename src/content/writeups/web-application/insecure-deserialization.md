---
title: "Identifying and Exploiting Insecure Deserialization"
description: "How to spot serialized objects in PHP, Java, and Ruby, tamper with their state, and turn gadget chains into file deletion or remote code execution."
category: "web-application"
date: 2026-09-27
tags: ["deserialization", "rce", "java", "php", "python"]
featured: false
draft: false
---

Insecure deserialization happens when an application rebuilds objects from data an attacker can modify. Serialization preserves an object's state as bytes so it can be stored or transported; deserialization reverses that process. If the input is not trusted and the resulting object reaches dangerous code, the attacker can change attributes, bypass authentication, or trigger a gadget chain that ends in remote code execution. The bug is easy to overlook because the payload usually looks like an opaque cookie.

## Overview

Applications serialize objects to keep session state, cache data, pass messages between services, and store form values. The resulting blob is often Base64-encoded and placed in a cookie or hidden field. Developers assume the client cannot forge it because the format is obscure. But obscurity is not integrity: Base64 is reversible, and the parser will instantiate whatever structure the attacker supplies.

The impact depends on the classes available to the application and what their methods do. A simple state change can turn a normal user into an administrator. A property later used as a file path can turn a profile update into arbitrary file deletion. With a usable gadget chain, deserialization can become code execution.

## How it works

Serialized formats are language-specific, but they share a recognizable trait: they encode class names, property names, and values in a structured way. Once you know the markers, you can find them in requests and responses.

PHP uses a mostly readable string format. The native functions are `serialize()` and `unserialize()`. This object:

```php
O:4:"User":2:{s:8:"username";s:6:"wiener";s:5:"admin";b:0;}
```

represents a `User` object with two properties: the string `username` set to `wiener`, and the boolean `admin` set to false. Type and length prefixes are part of the grammar, so any edit must preserve them.

Java uses a binary format. Serialized streams begin with the bytes `ac ed` in hex, which appear as `rO0` at the start of the Base64 representation. Classes that implement `java.io.Serializable` can be written by `ObjectOutputStream` and read by `ObjectInputStream`; `readObject()` is the method to look for during source review.

Ruby uses `Marshal.dump` and `Marshal.load`. The raw stream starts with `\x04\x08`, and Base64-encoded cookies often begin with `BAhv`. A Ruby object graph can include references to classes shipped with the language and its gems, which is exactly what a universal gadget chain needs.

## Walkthrough

### Editing an attribute

A session cookie contains a Base64-encoded serialized `User`. Decoding it reveals an `admin` flag set to false:

```php
O:4:"User":2:{s:8:"username";s:6:"wiener";s:5:"admin";b:0;}
```

Changing `b:0` to `b:1` and re-encoding the string produces an object the server treats as an administrator. The server deserializes the cookie without verifying its authenticity, then uses the resulting `admin` property in an authorization check. The same edit in an HTTP request looks like:

```http
GET /my-account HTTP/1.1
Host: LAB-ID.web-security-academy.net
Cookie: session=$TOKEN
```

The edit works because state is authoritative: there is no server-side record to compare and no signature to invalidate.

### Abusing type juggling

PHP's loose comparison operator is a second path. In PHP 7.x and earlier, an integer compared with a non-numeric string is evaluated by converting the string to an integer. The expression `0 == "anything"` is therefore true when the string does not begin with a number. If an access token is checked with `==` instead of a constant-time string comparison, replacing the token with the integer zero can satisfy the check:

```php
O:4:"User":2:{s:8:"username";s:13:"administrator";s:12:"access_token";i:0;}
```

The object now claims to be `administrator`, and the type change makes the token comparison pass. PHP 8 changed the behavior of comparisons between numbers and non-numeric strings, so this specific bypass does not work there, but the broader lesson remains: deserialized data can change type as well as value.

### Pivoting through application logic

Sometimes the dangerous operation is not an authorization check but a feature that acts on object properties. A profile deletion routine might remove the file named in `avatar_link`. If the attacker controls the serialized object, that property can point at any path the application user can delete. The serialized string's length prefixes must be updated to match the new path, and the request that triggers deletion must reach the vulnerable method. Gadget hunting starts with source: look for methods that pass deserialized properties into filesystem, command, or template operations.

### Building a gadget chain

A gadget chain links existing methods so that deserialization alone triggers harmful behavior. In Java, `readObject()` implementations in third-party libraries can invoke arbitrary methods. ysoserial generates payloads for known chains:

```bash
java --add-opens=java.xml/com.sun.org.apache.xalan.internal.xsltc.trax=ALL-UNNAMED \
  --add-opens=java.xml/com.sun.org.apache.xalan.internal.xsltc.runtime=ALL-UNNAMED \
  -jar ysoserial-all.jar CommonsCollections4 'id' | base64 -w0
```

The `--add-opens` flags are required on recent JDKs for reflective access to internal XML classes. In PHP, the equivalent is a chain of magic methods such as `__wakeup`, `__destruct`, and `__toString`. A destructor that unlinks an attacker-controlled path is enough for arbitrary file deletion. Private properties require null-byte prefixes in their serialized names, which must be URL-encoded when placed in a cookie. Ruby chains often abuse `Gem::Requirement`, `Gem::Installer`, and `Net::WriteAdapter` to convert a `Marshal.load` into a command execution.

## Detection and prevention

The safest rule is to never deserialize untrusted data. Prefer JSON or another data-only format, parse it with a schema, and construct objects explicitly instead of letting the parser instantiate arbitrary classes. If serialized objects must cross a trust boundary, protect them with an integrity check such as an HMAC and verify it before deserialization, but do not treat signing as a substitute for eliminating dangerous classes. Restrict what can be instantiated: Java's `ObjectInputFilter` and PHP's `allowed_classes` option limit the attack surface. Remove unused libraries, patch known gadget chains, and avoid magic methods that act on attacker-controlled properties. Log deserialization exceptions, because malformed payloads often precede exploitation.

## Key takeaways

- Serialized data is readable and editable; obscurity is not integrity.
- Preserve length prefixes and structure when tampering with PHP or Java objects.
- Type changes can bypass comparisons that value changes cannot.
- Gadget chains turn deserialization into file deletion or code execution.
- Prefer data-only formats and class allowlists over trusting serialized input.
