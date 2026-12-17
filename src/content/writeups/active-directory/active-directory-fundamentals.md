---
title: "Active Directory Fundamentals for Attackers"
description: "An attacker's introduction to Active Directory architecture, authentication, and the design decisions that make it a durable target."
category: "active-directory"
date: 2026-03-10
tags: ["active-directory", "kerberos", "windows"]
featured: true
draft: false
---

Active Directory (AD) is the identity layer behind most Windows enterprise networks. It stores users, computers, groups, printers and policies in a single directory, and it decides who can log on to what. For an attacker, that makes AD the highest-value target on the network: one valid identity can unlock mailboxes, file shares, management consoles and, eventually, the domain itself.

## Overview

A domain is a collection of users and computers managed under one administrative boundary. The server that hosts the directory services is the Domain Controller (DC). Most organizations replicate several DCs so authentication survives a single failure; to most users the system is invisible — they simply log in.

Two ideas matter when you approach AD as a target. First, AD is a database with an authentication service attached. Second, almost every object in that database has permissions attached to it, and permissions can be delegated incorrectly. Many of the most reliable attack paths come from abusing legitimate features rather than exploiting memory corruption.

## Physical components

The DC runs the AD Domain Services role and holds four responsibilities:

- Hosting a writable copy of the directory store
- Authenticating and authorizing users and computers
- Replicating changes to other DCs in the domain and forest
- Allowing administrators to manage accounts and network resources

The directory itself lives in `NTDS.dit`, normally under `%SystemRoot%\NTDS`. That file contains the objects, attributes and password hashes for the domain. It is locked by the directory service while the DC is running, which is why dumping it usually requires a backup, a volume shadow copy or replication rights. From an assessment standpoint, `NTDS.dit` represents the crown jewels: read access to it is effectively game over.

Additional physical pieces include SYSVOL, a replicated share that stores Group Policy and logon scripts, and the DNS service that clients use to locate DCs and Kerberos services. Both are regularly abused during assessments because they are readable by ordinary domain users.

## Logical structure

AD organizes objects into a hierarchy:

- **Schema** — defines every object class and attribute the directory can hold.
- **Domains** — administrative, replication and authentication boundaries.
- **Trees and forests** — groups of domains that share a namespace or a trust relationship.
- **Organizational Units (OUs)** — containers used to delegate administration and link Group Policy Objects.
- **Security groups** — the primary mechanism for granting access.

Trusts between domains and forests are especially interesting. A trust lets identities from one domain authenticate in another, so a foothold in a low-value domain can become a path into a parent forest if trust direction and SID filtering are misconfigured.

```text
Forest: corp.local
├── Domain: corp.local
│   ├── OU: Workstations
│   ├── OU: Servers
│   └── OU: Service Accounts
└── Trust ──▶ partner.local (one-way, inbound)
```

## Authentication

AD supports several authentication mechanisms, and each one has its own attack surface:

- **Kerberos** — the default for domain logons. A client authenticates once and receives a Ticket Granting Ticket (TGT), then requests service tickets (TGS) for individual resources. Ticket lifetimes, delegation settings and service account passwords create opportunities such as Kerberoasting and delegation abuse.
- **NTLM / NetNTLM** — a challenge-response protocol still used by many services. Applications can forward authentication to a DC, which makes captured challenge-response exchanges useful for offline cracking or relaying.
- **LDAP** — used by third-party applications to bind against the directory. Simple binds transmit passwords unless the channel is encrypted, and appliance configuration pages often store service credentials insecurely.
- **RADIUS** — commonly used by VPNs and network equipment to delegate authentication to AD.

```text
User ── AS-REQ ─────────▶ DC ── TGT ─────────▶ User
User ── TGS-REQ (SPN) ──▶ DC ── Service TGS ─▶ User
User ── Service TGS ────▶ Application Server
```

This ticket exchange is efficient and centralized, but it also means that anyone who can obtain a ticket or a password hash can often reuse it elsewhere. Kerberos was designed for a trusted network, not for a flat one where workstations can talk to each other freely.

## Why Active Directory is a durable target

AD is attractive because it rarely needs a patchable exploit. Attackers abuse features: group membership, ACLs, delegation, legacy protocols and weak password practices. It is also ubiquitous, deeply integrated with endpoint management, and difficult to replace. A single over-privileged service account or a forgotten legacy protocol can undermine an otherwise mature security program.

The practical lesson is that AD security is configuration security. Patching domain controllers matters, but the bigger wins come from reducing the number of identities that can reach Tier 0, removing unnecessary delegation, and making credential theft harder at every layer.

## Detection and prevention

Defenders should treat AD as Tier 0 infrastructure. Practical controls include:

- Separate domain administration from day-to-day accounts and workstations.
- Disable LLMNR, NBT-NS and other legacy name-resolution protocols.
- Enforce LDAP signing and channel binding, and prefer LDAPS.
- Rotate service account passwords and use group managed service accounts where possible.
- Monitor DC security logs, replication rights and changes to privileged groups.
- Audit ACLs and remove unnecessary delegated permissions.
- Protect and back up `NTDS.dit`, and test recovery procedures.

## Key takeaways

AD centralizes control, which is exactly why it centralizes compromise. Understanding the physical store, the logical hierarchy and the authentication flows gives you the map you need before touching a single tool. Most real-world AD attacks are not exotic; they are legitimate features used without the guardrails the vendor expected.
