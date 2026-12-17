---
title: "Domain Enumeration: Mapping an Active Directory Environment"
description: "A practical workflow for mapping users, computers, groups, trusts, and attack paths in an Active Directory environment."
category: "active-directory"
date: 2026-03-12
tags: ["active-directory", "enumeration", "bloodhound"]
featured: false
draft: false
---

Enumeration is the phase that turns a list of reachable IP addresses into a map of identities, permissions and relationships. Active Directory is designed to answer questions, which means a low-privileged domain account can usually reveal far more than defenders expect. The goal is not to dump every object, but to find the shortest path from where you are to where the organization cares most.

## Overview

A useful AD enumeration effort answers six questions:

1. What domains and forests exist, and how are they trusted?
2. Which users, computers and groups are present?
3. Who holds privileged membership, directly or through nesting?
4. Which accounts have service principal names (SPNs) or weak Kerberos settings?
5. What permissions and sessions connect ordinary objects to privileged ones?
6. Which shares, GPOs and certificate templates are exposed?

In a lab, the domain `corp.local` and the DC at `<DC-IP>` are good placeholders. Everything below assumes an authorized assessment with a valid low-privileged account; some queries also work unauthenticated, which is itself a finding worth noting.

## How it works

AD is queried over LDAP. Tools simply wrap LDAP filters in convenient syntax. The main options are:

- **PowerView** — PowerShell functions such as `Get-DomainUser` and `Get-DomainComputer`.
- **ActiveDirectory PowerShell module** — Microsoft's `Get-ADUser`, `Get-ADGroup` and related cmdlets.
- **BloodHound / SharpHound** — collects objects, sessions and ACLs, then visualizes attack paths.
- **Native tools** — `net`, `nltest`, `dsquery` and `setspn`.
- **Linux tooling** — `ldapsearch`, `enum4linux-ng`, `windapsearch` and `bloodhound-python`.

PowerView and the AD module overlap heavily. Use whichever is available and cross-check important results with a second source.

## Walkthrough

Start with the domain context and its security policy:

```powershell
Get-Domain
Get-DomainSID
(Get-ADDomain).DomainSID

Get-DomainPolicyData
(Get-DomainPolicyData).systemaccess
```

The password policy matters because the lockout threshold determines whether password spraying is safe. The Kerberos policy tells you how long tickets remain valid, which affects both attack and detection windows.

Next, enumerate users, computers and privileged groups:

```powershell
Get-DomainUser | Select-Object samaccountname,description
Get-DomainComputer | Select-Object dnshostname,operatingsystem
Get-DomainGroupMember -Identity "Domain Admins" -Recurse
Get-DomainGroupMember -Identity "Enterprise Admins" -Recurse
```

Descriptions frequently contain passwords or hints, and recursive membership exposes accounts that are privileged only through nested groups. For a broader view of group structure:

```powershell
Get-DomainGroup | Select-Object samaccountname,membercount
Get-DomainGroupMember -Identity "Remote Management Users" -Recurse
```

Service principal names identify Kerberoastable accounts. Any authenticated user can request a service ticket for an SPN, and the ticket is encrypted with the service account's password hash:

```powershell
Get-DomainUser -SPN
setspn -T corp.local -Q */*
```

Trust relationships often provide the path between a compromised domain and a more valuable one:

```powershell
Get-DomainTrust
Get-ForestTrust
nltest /domain_trusts /all_trusts /v
```

Shares and Group Policy are worth checking for readable scripts, credentials and deployment artifacts:

```powershell
Find-DomainShare -CheckShareAccess
Get-DomainGPO | Select-Object displayname,gpcfilesyspath
```

Finally, collect the graph data that ties identities, sessions and ACLs together:

```bash
SharpHound.exe -c All --zipfilename corp.zip
```

From Linux, the equivalent collection can be run with:

```bash
bloodhound-python -u 'LAB\user' -p '$PASSWORD' -d corp.local -ns <DC-IP> -c all
```

Import the archive into BloodHound and run the built-in queries. The highest-value ones are usually "shortest path to Domain Admins", "kerberoastable users with a path to DA", "unconstrained delegation systems" and "principals with DCSync rights".

A quick unauthenticated sanity check is also useful:

```bash
ldapsearch -x -H ldap://<DC-IP> -s base namingcontexts
enum4linux-ng -A <DC-IP>
```

If anonymous binds return user lists or policy information, document it as an exposure even if it does not directly lead to compromise.

## Analysis priorities

Once the raw data is collected, focus on:

- Direct and nested memberships in Domain Admins, Enterprise Admins, Administrators and Account Operators.
- Accounts with `DontReqPreauth` set, which are candidates for AS-REP roasting.
- Kerberoastable service accounts, especially those with old passwords and high privileges.
- Unconstrained and constrained delegation, including protocol transition settings.
- ACL edges such as `GenericAll`, `GenericWrite`, `WriteDACL`, `WriteOwner` and `ForceChangePassword`.
- Sessions on DCs and other Tier 0 systems; a session means usable credentials are present.
- GPO control and SYSVOL content that could influence many hosts at once.
- Trusts that allow SID history or authentication across forest boundaries.

## Detection and prevention

Enumeration looks like normal directory traffic, so prevention is about reducing what a normal account can see:

- Remove unnecessary read permissions on privileged objects.
- Limit anonymous LDAP binds and restrict LDAP access to management networks.
- Deploy honeytoken users and computers, and alert when their attributes are queried.
- Monitor directory access events (for example, event ID 4662) and unusual LDAP filter patterns.
- Use tiered administration so that a workstation compromise does not yield domain-wide visibility.
- Run BloodHound defensively and remediate the paths it finds before an attacker uses them.

## Key takeaways

Enumeration converts a network into a graph of identities and relationships. The most valuable output is not a list of users but a ranked set of paths to Tier 0. Collect broadly, verify with a second tool, and always ask what a defender would see when you run the query.
