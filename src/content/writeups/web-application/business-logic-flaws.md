---
title: "Business Logic Flaws: When the Application Enforces the Wrong Rules"
description: "Client-side tampering, arithmetic abuse, and broken workflow enforcement show why business logic flaws are a design problem, not an input-validation problem."
category: "web-application"
date: 2026-12-15
tags: ["web-application","business-logic","logic-flaws"]
featured: false
draft: false
---

Business logic flaws are the vulnerabilities left when every payload passes the scanner. The application is not confused by malformed input; it follows its own instructions faithfully, and the instructions are wrong. These bugs sit in the gap between what the code permits and what the business intended, and are usually found by watching request sequences, not fuzzing strings.

## Overview

Most security testing asks whether input can break a query or escape a template. Business logic testing asks a different question: can a legitimate action, taken in an unintended order or with an unintended value, produce an outcome the business would never allow? Nothing looks malformed, so these flaws rarely raise errors and are hard for scanners to find. The application answers `200 OK` while selling a product below cost or granting a privilege it never meant to grant.

Two questions drive the class. What does the server accept from the client that it should derive itself? And what does the server assume about the sequence of steps leading to a request? A third theme is inconsistent interpretation of one value across components.

## How it works

A shopping flow shows the pattern clearly: its rules are explicit. Items have prices, quantities are positive, totals are computed, discounts have limits, and checkout happens in sequence.

### Trusting values the browser calculated

When an item is added to a cart, the browser usually sends a product id and a quantity. Some implementations also include a price, because the front end rendered it:

```http
POST /cart HTTP/1.1
Host: <target>
Content-Type: application/x-www-form-urlencoded

productId=14&quantity=1&price=1.00
```

If the server stores the submitted price instead of looking it up, the client has chosen what it pays. Hidden fields, totals, discount amounts, shipping costs, and JSON fields dropped by the UI belong to the same list. Every byte the browser sends is user-controlled, including values the user never saw. Recompute price and total from the catalogue rather than trusting the request.

### Arithmetic the business never planned for

Quantity is another trust boundary. Accepting a negative number lets a line item subtract value, so a large negative quantity produces a negative total that a real item can then offset until the order falls inside the available credit. The check "is the total affordable?" passes, but the rule "every quantity is at least one" was never enforced.

A subtler case is accumulation overflow. If a server holds totals in a fixed-width integer and accepts repeated small additions, it can be walked past the maximum value until the counter wraps to its minimum. Further additions then climb back toward zero, letting an attacker land on a total that is both positive and affordable. The arithmetic is right at each step; only the assumption that accumulation is bounded is wrong. Use integer minor units with explicit bounds and cap cart quantities and totals.

### Sequence and state

Workflow flaws come from forgetting that request order is attacker-controlled. Suppose checkout redirects to a confirmation page and that page marks the order as paid. Replaying the confirmation request later, after adding new items to the cart but without running checkout again, can finalise an unpaid order. The application tied its "order paid" decision to a display step, not a state transition.

The same idea applies to setup flows. If a user chooses a role after login and a request in that sequence is dropped or replayed, the session can reach a privileged default the flow never granted. State changes must be validated against server-side state and one-time tokens, and an incomplete flow must never inherit privilege.

### Inconsistent interpretation of one value

Some flaws come from disagreement between components. If registration validates a long email address while storage truncates it to a fixed length, the stored value can end up matching a privileged domain even though the original belonged to the attacker. The validator saw the full string and the authorisation check saw a prefix.

The fix is structural. Normalise once, validate the final stored form, reject over-long values instead of truncating them, and authorise against the persisted canonical value.

### Rule reuse and round-trip arbitrage

Business rules also fail at the policy level. A coupon endpoint that rejects the same code twice in a row but checks only the most recent application lets an attacker alternate two codes and apply both repeatedly. A gift-card feature that costs face value minus a discount but credits the full face value on redemption creates a repeatable profit loop. Neither case tampers with a single request; both abuse the accumulation of legitimate transactions.

Prevention starts with centralised policy, per-user and per-order limits, idempotency keys, and a ledger that reconciles purchases against redemptions. Dual-use endpoints need the same scrutiny. If a password-change handler reads `username` from the request body and lets the current-password check be removed, the session is no longer the source of identity. Identity and privilege must come from the session, never from client-supplied parameters.

## Detection and prevention

Threat-model the business rules, not only the code paths. Write down the invariants ("quantities are positive", "price comes from the catalogue", "checkout is finalised once") and enforce each from authoritative server-side data. Model workflows as explicit state machines and reject transitions from states you cannot prove were reached. Use one-time tokens for confirmation, bind identity to the session, and require reauthentication for sensitive actions.

For numeric fields, validate signs and ranges, use decimal money with explicit bounds, and cap totals. Centralise discount and redemption logic and reconcile ledgers. Instrument the system: alert on negative quantities, volume spikes, repeated coupon use, and orders whose recorded total differs from the recomputed one. Test rules adversarially by skipping and repeating steps, replaying earlier responses, and changing fields the UI hides. Rate limiting and monitoring shorten the window, but they do not replace a correct rule.

## Key takeaways

- Logic flaws are requirement bugs: the code does what it was told, and what it was told is unsafe.
- Nothing from the browser is trustworthy, including prices, totals, roles, and hidden fields.
- Enforcement must happen at the point of action; confirmation pages, redirects, and UI state are not controls.
- Money should be bounded, recomputed, and recorded in a ledger, with limits on quantities and policy reuse.
