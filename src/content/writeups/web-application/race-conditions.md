---
title: "Race Conditions: Winning the Window Between Check and Use"
description: "How concurrent requests break server-side assumptions, from limit overruns to single-packet attacks, and how to test and harden the race window."
category: "web-application"
date: 2026-12-15
tags: ["web-application","race-conditions","concurrency"]
featured: false
draft: false
---

Most web application bugs are deterministic: bad input yields a bad response. Race conditions are different. Each individual request looks valid, but requests arriving at the same moment combine to break an invariant the developer assumed was guaranteed. The trigger is timing, not a malformed payload.

## Overview

A race condition is a flaw where the outcome depends on the relative timing of concurrent operations. The classic form is a time-of-check to time-of-use (TOCTOU) gap: code reads a value, decides an action is allowed, and then acts after the value could have changed. Single-threaded code is largely immune. A concurrent server is not.

Web servers are concurrent by design. Worker pools, threads, and event loops handle many users at once, with state shared through database rows, cache entries, files, and in-memory objects. The usual sequence is: request A reads state and passes a condition; request B reads the same stale state and also passes; both commit, each believing it acted first. Two guests phoning a restaurant simultaneously can both be told that table 17 is free. Neither host lied; the reservation flag simply did not exist when both looked.

The security impact usually lands in business logic: double-spent balances, multi-redeemed coupons, duplicate votes, bypassed quotas, or skipped verification. Because the broken promise concerns money, identity, or authorisation, the abuse is often repeatable at scale.

## Where the window opens

The vulnerable shape is check-then-act code that is not atomic. A withdrawal reads the balance, confirms it is sufficient, and subtracts the amount in separate steps; two requests can both pass the check before either write lands. Transactions do not automatically fix this. Under weaker isolation, or when the check reads one row while the update writes another, two transactions can see a valid state and commit changes that together break an invariant. A row lock, conditional update, or unique constraint lets the database arbitrate, while optimistic version columns reject stale writes.

The race also exists across endpoints. A multi-step flow may be treated as sequential by convention — step one, then step two — without being enforced server-side. Firing later stages concurrently, or mixing operations that each assume a different prior state, can skip validation or apply a transition twice. Server-side session state can also be mutated by one request while another reads it.

Race windows can be small but are not uncontrollable. Synchronised delivery releases many requests together; a last-byte single-packet attack assembles most of each request and releases the finishing bytes at once, while HTTP/2 multiplexing removes much network jitter. A flaky race becomes reliable once an attacker stops depending on luck.

## Representative patterns

**Limit overrun.** A capped value — a voucher's remaining uses, a withdrawal limit, a stock count — is checked and then decremented in two operations. Simultaneous requests all read the old value; either the last write wins or every request is accepted.

**Single-use tokens and state machines.** Password-reset tokens, invite codes, and one-time links are meant to be consumed once. If consumption is a read, a check, and a delete, parallel uses can all succeed. Approval or checkout flows that record progress in a session or database row may likewise allow stages to run out of order.

**Duplicate-resource creation.** Where uniqueness is enforced only in application code, an attacker can race two requests to create duplicate accounts, attach one email twice, or place duplicate orders. A database unique index removes the gap.

**File and filesystem work.** Uploads or generated files with predictable temporary names can be overwritten between validation and use if another request touches the same path at the right time.

## Finding the window

Start from business rules, not payloads. List operations where repetition or interleaving would matter: payments, discounts, votes, invitations, quota changes, account recovery, and refunds. Test one at a time with two test accounts.

For each candidate, replay the request with the same authenticated context and compare sequential with parallel behaviour. A controlled reproducer should release requests from a barrier so they start together, not merely run in a tight loop. HTTP/2 often helps, but check first whether the proxy serialises requests on one connection. Observe server-side state, not just responses: two success responses can leave an impossible state, and a request that looks like it failed may still have applied. Verify counts, balances, and records through the application, repeat enough to distinguish a race from retries, and log timing. Once confirmed, vary request count and timing to establish reliability and test whether other endpoints share the defect. Use test accounts and staging, or obtain explicit authorisation; concurrency can add load and duplicate records quickly.

## Detection and prevention

Treat atomicity as something to design and verify:

- Collapse check-and-act into one database operation where possible: a conditional `UPDATE ... WHERE balance >= :amount`, a unique constraint, or `SELECT ... FOR UPDATE` inside a transaction.
- Pick an isolation level suited to the data and handle write conflicts with bounded retries. Do not assume a transaction implicitly locks every row it reads.
- Use optimistic versioning for records edited concurrently, and unique constraints or idempotency keys for payments, orders, and one-time tokens.
- Enforce state machines server-side: validate the current state during the same atomic update that changes it, rather than trusting request order.
- Treat rate limiting as friction, not a fix; it reduces volume but does not make check-then-act safe.
- Log and alert on duplicate coupons, repeated one-time actions, and bursts of identical requests. Add concurrency cases to load tests and code review.
- When serialisation is unavoidable, use a properly scoped lock with fencing or expiry handling; a lock is only as strong as the slowest operation inside it.

## Key takeaways

Race conditions exploit normal concurrency, not exotic parser bugs, and their impact is usually business logic gone wrong. Small windows can be made reliable, so "too hard to hit" is not a defence. The durable fix is to make critical operations atomic at the storage layer and enforce state transitions where the state is written. Review every point where code reads a value and later acts on it.
