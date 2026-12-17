---
title: "Cloud Identity and Access Management: Identities, Policies, Roles, and Privilege Escalation"
description: "How cloud IAM reaches authorization decisions, where weak policies become escalation paths, and how least privilege, federation, SSO, and MFA reduce the blast radius."
category: "cloud-security"
date: 2026-12-15
tags: ["cloud-security", "iam", "least-privilege", "privilege-escalation"]
featured: false
draft: false
series: "cloud-security"
seriesPart: 2
---

In a cloud environment almost every action is an API call, and identity and access management (IAM) decides whether it succeeds. IAM is therefore the control plane's perimeter: a bad permission can reach every resource, role, and account a principal can touch.

## Overview

Cloud IAM answers three questions: who is calling, what are they allowed to do, and for how long? It is built from a small set of primitives.

- **Identities** represent principals: human users, groups, and workload identities such as service accounts and instance roles. Non-human identities usually outnumber human ones.
- **Policies** describe permissions as allow or deny statements over actions and resources, often with conditions such as source network, MFA presence, resource tag, or time of day.
- **Roles** bundle permissions into an assumeable identity. A principal with the right trust relationship can obtain temporary, session-scoped credentials for the role.

Policy evaluation is not a simple lookup: effective permission is the union of every path that can grant it, minus any explicit deny. An attacker looks for every path, not just the one a review table describes.

## Identities, policies, and roles in practice

A role carries permissions while a trust policy says who may assume it. Cross-account and workload access normally run through that boundary: the workload assumes a role and receives temporary credentials.

Two mistakes recur in policy analysis. First, **resource-scoping**: a statement allows an action but uses `*` for resources or actions, so it applies far beyond the intended data set. Second, **trust policy breadth**: a role meant for one workflow is assumable by any principal or a whole external account, with no condition on who assumes it or why. Wildcards, missing conditions, and unexamined interaction between identity-based and resource-based policies are the core of broken access control.

## Managed identities and metadata services

Workloads need credentials too, and long-lived access keys stored in a file or environment variable are exactly what an attacker wants to find. Managed identities replace those keys with provider-issued temporary credentials fetched automatically, but the credential source becomes an endpoint.

A workload metadata service is reachable by anything on the host, and often by anything that can make an outbound HTTP request. Server-side request forgery into that endpoint turns an application bug into credential theft, because the workload's identity is inherited by whoever receives its token. Managed identities reduce static secrets, but an over-privileged workload identity still turns an application bug into a control-plane compromise.

## IAM privilege escalation

IAM privilege escalation is rarely a memory-corruption exploit. It is a legitimate permission used to reach a more privileged position. Patterns include:

- **Policy modification.** Editing a policy attached to a more privileged identity can grant additional access.
- **Trust alteration.** Editing a role's trust policy can let a principal assume a role it was never meant to reach.
- **Credential creation.** Permission to create keys or tokens for another identity is effectively control of it.
- **Role passing.** Launching or configuring a workload with a privileged role often lets an attacker run code or configuration under that role.
- **Workload execution.** Modifying a job, function, or service that holds a stronger identity makes that identity do the work.

IAM analysis is graph-shaped: identities point at permissions, permissions at resources and roles, and roles back at identities. Even read-only permissions may expose the next account or secret. Any permission that can change permissions, trust, or code execution is an escalation edge until proven otherwise.

## Least privilege

Least privilege means granting the smallest set of actions on the smallest set of resources, under the tightest conditions, for as long as needed: separate duties, give workloads only the role they need, and treat broad elevation as a temporary, logged event.

Least privilege has a precondition: you cannot reduce permissions in policies you do not know about. Inventory identities, attach ownership metadata, and analyze effective permissions across identity policies, resource policies, and role trust relationships. Unused permissions and stale roles are not clutter; they are latent escalation paths.

## Federation, SSO, and MFA

Federation lets an external identity provider authenticate the user and issue a token that the cloud trusts; the cloud then assumes a role based on that token. SSO gives users one login across many services without a long-lived cloud password to leak, and replaces standing administrator credentials with token exchange.

Federation moves risk into the mapping: if every identity-provider user maps to a privileged role, the blast radius is centralized. Constrain trust by issuer, audience, and principal, and map roles to least-privilege IdP groups.

MFA protects the human step in that chain. Require it for every human principal, especially those able to modify policies or trust, and enforce it as a policy condition on sensitive roles. Watch for re-enrollment fallout, recovery-path abuse, and MFA-fatigue attempts; keep emergency access in dedicated break-glass identities, tightly privileged and monitored.

## Detection and prevention

- Inventory every identity, including workload identities, attach an owner, and remove unused principals and permissions during periodic review.
- Continuously evaluate effective permissions and the trust graph; flag wildcard actions, wildcard principals, and role-chaining paths.
- Use permission boundaries and organization-level guardrails, and deny dangerous IAM mutations to all but a tiny, monitored administrative role.
- Prefer federation, managed identities, and short-lived role sessions; retire static access keys, require MFA for humans, and bind MFA to sensitive actions as a policy condition.
- Monitor control-plane audit logs for policy edits, trust-policy changes, access-key creation, unexpected assume-role calls, and cross-account access.
- Restrict workload access to metadata services and unnecessary outbound traffic, and monitor for credential replay from unexpected hosts; keep a revocation playbook so keys can be rotated and sessions invalidated quickly.

## Key takeaways

Cloud IAM is the perimeter. Effective permission comes from identity policies, resource policies, trust relationships, and role chains — so reviewing only attached policies leaves shadow paths unexamined. Most privilege escalation is the legitimate use of a dangerous permission, especially any permission that edits policies, changes trust, creates credentials, or places a privileged role near attacker-controlled execution. Least privilege, managed identities, federation, SSO, and MFA reduce standing credentials and blast radius, but they need recurring inventory and audit-log monitoring so that a single over-broad role or altered trust policy is caught before the next hop.
