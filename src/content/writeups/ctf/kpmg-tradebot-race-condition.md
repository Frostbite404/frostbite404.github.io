---
title: "TradeBot: Racing a Non-Atomic Settlement Check"
description: "A learning note on spotting and exploiting a TOCTOU race in an MCP stock-trading service's settlement engine."
category: "ctf"
date: 2026-12-16
tags: ["ctf", "race-condition", "mcp"]
featured: false
draft: false
---

TradeBot was an API-style challenge wrapped in a stock-trading theme. Instead of the usual REST endpoints, the service exposed its tools through the Model Context Protocol (MCP) over HTTPS. That protocol layer was the first thing I had to learn: tool discovery lived behind a JSON-RPC style `tools/list` call, and responses arrived as server-sent events rather than plain JSON bodies. Before thinking about exploitation I spent a while simply mapping what the service let me do.

## Context and reconnaissance

The MCP interface advertised tools for checking health, listing instruments, reading prices and stock information, viewing a portfolio, reading a risk report, checking order status, and placing buy or sell orders. My first pass was deliberately boring: call the read-only tools, read their descriptions, and look for anything that described internal state. The `get_risk_report` tool stood out because it returned engine configuration rather than market data. It reported a limit of nineteen concurrent settlements, zero in flight, a routing latency of about one second, a fill latency of under a second, and an integrity flag that was initially fine.

The challenge hint was the real turning point: the engine decides whether it can settle an order before it finishes routing it, and it never checks again. That sentence describes a time-of-check to time-of-use problem almost word for word. I had the capacity number and the size of the window; now I needed to make more orders pass the check than the engine could actually settle.

## The core bug

The settlement engine's capacity check and its slot reservation were not atomic. Each incoming order read the "settlements in flight" value, compared it against the limit, and only later incremented anything. Because routing took roughly a second, a large group of orders could all read the same pre-increment state and all conclude that there was room. None of them reserved a slot at check time, so the engine's exclusivity invariant broke as soon as they reached settlement together.

This is the classic check-then-act pattern: the check is correct in isolation, but nothing ties it to the action it is supposed to guard. The latency did not create the bug, it only widened the window enough to make it reliable.

## How the chain worked

The flow was conceptual rather than complicated. First I negotiated an MCP session and kept the session identifier the protocol required. Then I read the risk report to learn the concurrency limit and the approximate routing delay. Finally I submitted far more orders in parallel than the limit allowed, using one-share buy orders so nothing else got in the way. The point was not to buy stock; it was to have many settlement requests past the check before the first one could reserve its slot.

When the oversubscription happened, the engine's own reconciliation path noticed the violated invariant. That path was supposed to protect a reserve instrument that is not on the public order book, and instead of failing closed it returned the sealed record in its response. In other words, the bug gave me two separate lessons: a race broke an invariant, and the error path turned the violation into disclosure.

## Dead ends and corrections

My first attempts were sequential: place an order, wait, place another. Nothing happened, because each settlement finished and decremented before the next check ran. Increasing the order quantity was also a dead end — quantity was never the controlled resource. The lever was parallelism, not volume, and the requests had to land inside the routing window together.

There were two mechanical obstacles as well. The service expected MCP-specific headers and a valid session identifier, so early requests failed for protocol reasons rather than logic reasons. And the responses were streamed as server-sent events, so a naive JSON parser missed the useful payload until I inspected the event data instead.

## What I learned

Race conditions are about invariants, not syntax. The most useful reconnaissance here was not finding an endpoint but understanding the engine's state model: what is counted, when it is incremented, and how long the gap is. The hint was also a genuine specification of the flaw. Reading it literally pointed at the check and the missing re-check.

I also learned that error paths deserve as much attention as success paths. A fail-closed design would have returned an error with no data; this one chose to "reconcile" by disclosing the sealed record. Any handler that reacts to an invariant violation by returning protected state is effectively an oracle.

## Key takeaways

- Non-atomic check-then-act patterns are exploitable whenever the gap between check and use can be observed, and network latency makes that gap measurable.
- Parallelism, not payload size, is usually the variable to push past a concurrency limit; align requests inside the window.
- Read tool metadata and risk/status endpoints; they often describe the exact control you need to defeat.
- Error and reconciliation paths can leak data when they fail open. They should fail closed and log the violation.
- The fix is an atomic reservation (lock, semaphore, or compare-and-swap) plus a re-check at the point of use.
