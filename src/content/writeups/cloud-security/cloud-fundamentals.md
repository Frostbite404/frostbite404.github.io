---
title: "Cloud Fundamentals: Service Models, Shared Responsibility, and What You Actually Own"
description: "A practical grounding in IaaS, PaaS, and SaaS, the shared responsibility model, and the parts of the cloud attack surface defenders really need to watch."
category: "cloud-security"
date: 2026-12-15
tags: ["cloud-security", "cloud-fundamentals", "shared-responsibility", "attack-surface"]
featured: false
draft: false
series: "cloud-security"
seriesPart: 1
---

Cloud computing replaces a physical data center with API calls. The first wave of public cloud services arrived in the mid-2000s — SQS in 2004, followed by S3 and EC2 in 2006 — and the model has only expanded since then. For a defender, the important shift is not where the machines live. It is who owns which security decisions, and how many of those decisions are now configuration rather than hardware.

## Overview

Three service models describe how much of the stack the provider operates. They are useful shorthand, but they are also the first thing to clarify in any cloud assessment.

- **IaaS (Infrastructure as a Service).** The provider supplies compute, storage, and networking. The customer is still responsible for the guest operating system, the runtime, the application, its data, and every identity and configuration decision.
- **PaaS (Platform as a Service).** The provider also operates the operating system and runtime. The customer supplies code, configuration, data, and access control, and generally has less visibility into the underlying host.
- **SaaS (Software as a Service).** The provider runs the whole stack. The customer still owns its data, its users, how those users are authenticated, what they are allowed to do, and what gets connected to the service.

The pattern across all three is that responsibility moves up the stack as the abstraction level rises, but accountability for data and access never moves out the door. A common failure is treating a managed service as "secure by default" and assuming the provider has covered controls that are in fact the customer's job.

## The shared responsibility model

The shared responsibility model is a framework for making that division explicit so the provider and the customer can build a secure, functional cloud environment together. The shorthand is security *of* the cloud versus security *in* the cloud.

The provider owns the facilities, hardware, hypervisor, and — depending on the service — the management plane and runtime. The customer owns the data, the identities, the permissions, the configuration of every service it enables, and the code it deploys. With clearer responsibilities, organizations navigate cloud security complexity far better because nobody is guessing where their control boundary sits.

Where that boundary is drawn determines almost everything else: what you have to patch, what you have to log, what you have to encrypt, and what you can reasonably claim in an incident review.

## Global infrastructure and resilience

Cloud infrastructure is designed for high availability and fault tolerance. Availability Zones are built as isolated resources, each with independent power, networking, and connectivity. The operational recommendation is to distribute workloads across multiple zones so that an outage in one zone does not interrupt the application. Redundancy and resource isolation are what turn that design into resilience.

Security follows the same shape. Backups, encryption keys, audit logs, and identity providers are all single points of failure if they live in only one place. Multi-zone or multi-region design is usually discussed as an availability topic, but it is equally a security and recovery topic: an attacker who compromises one zone, account, or key boundary should not be able to take the recovery path with them.

## The cloud attack surface

Cloud changes what an attacker can reach and how quietly they can do it.

**The control plane is the surface.** Most cloud resources are created, changed, and exposed through APIs. A single misconfigured permission or an overly broad identity policy can grant more than a compromised server ever did, because it reaches the whole account rather than one host.

**Identities become the perimeter.** Human users, service accounts, roles, and workload identities are all principals that authorize API calls. Long-lived keys and over-privileged roles are the cloud equivalent of a domain admin sitting on a workstation.

**Resources are elastic and short-lived.** Instances and containers appear and disappear, so inventory and logging have to be automated from day one. An asset that is never inventoried is never defended or decommissioned.

**Metadata services blur the workload boundary.** Workloads often fetch temporary credentials from an instance metadata service. Anything that can make a request to that endpoint — including server-side request forgery — can inherit the workload's identity.

**Network edges are less meaningful.** Public endpoints, cross-account trusts, and managed-service integrations mean "inside" and "outside" are not the same reliable boundary they were on a flat network.

## Detection and prevention

- Map each workload to its service model and write down who owns each control: data, identities, OS, network, logging, and recovery.
- Treat the control plane as a protected asset: require strong authentication for human administrators, prefer short-lived credentials, and keep privileged identities to a minimum.
- Enable provider audit logging and centralize it early; alert on sensitive API calls, permission changes, key creation, and trust-policy edits.
- Inventory resources with consistent tagging and review public exposure (storage, databases, endpoints) on a schedule.
- Protect workloads from metadata abuse: restrict which workloads can reach the metadata service endpoint, block outbound access that is not needed, and prefer managed identities over static keys.
- Design for zone failure and test recovery: replicate data and backups across boundaries, and encrypt with keys held in a separate trust domain.
- Encrypt data at rest and in transit, with customer-held keys where the data sensitivity justifies the operational cost.
- Track the provider's attestations and your own configurations as two separate assurance streams; a shared responsibility model is an agreement, not a guarantee.

## Key takeaways

Cloud does not remove security responsibility; it redistributes it. The service model tells you where your responsibility starts, and the shared responsibility model tells you what you still own regardless of where the provider draws the line. In practice, the attack surface concentrates on the control plane, on identities and permissions, and on configuration that is easy to create and easy to leave exposed. The defensive priorities follow: know your boundary, log the control plane, minimize privilege, and design resilience so that one compromised zone or key does not become the whole incident.

