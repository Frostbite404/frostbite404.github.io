---
title: "Breaching Active Directory: LDAP and Authentication Attacks"
description: "How NetNTLM and LDAP authentication work, and how weak bind configurations and pass-back attacks expose the first set of domain credentials."
category: "active-directory"
date: 2026-03-16
tags: ["active-directory", "ldap", "ntlm"]
featured: false
draft: false
---

Every Active Directory compromise starts with a credential. Before an attacker can enumerate the domain, move laterally or escalate privileges, they need at least one valid identity — or a way to capture authentication material from someone who already has one. This article looks at the two authentication mechanisms most often exposed at the edge of an AD environment, NetNTLM and LDAP, and at the configuration mistakes that turn them into an initial-access path.

## Overview

AD does not only authenticate users at a Windows logon screen. File shares, printers, VPNs, internal web applications and CI systems all delegate authentication to the domain. Each integration is a potential entry point:

- Legacy applications may accept NTLM and forward it to a domain controller.
- Third-party products frequently bind to LDAP with a service account.
- Appliances such as printers and network devices often ship with weak management interfaces.

An assessment should therefore look at authentication infrastructure, not just internet-facing web apps. The most productive targets are integrations that store or transmit domain credentials and devices that let an administrator configure an LDAP server address.

## How NetNTLM authentication works

NTLM is a challenge-response suite used to prove a user's identity without sending the password itself. In a domain, the application usually acts as a middleman: the client sends a challenge response, the application forwards it to a DC, and the DC returns the result. If the exchange succeeds, the application lets the user in. This is convenient because the application never needs to store the password, but it also means the application can capture a response that is useful to an attacker.

The captured value is a NetNTLMv2 challenge response. It is not a credential on its own, but it is useful two ways: a weak password can be cracked offline, and the response can be relayed to a service that accepts unsigned authentication. The same property makes broadcast name-resolution poisoning effective: a user who mistypes a share name sends their response to whoever answers the lookup first.

## LDAP authentication and the pass-back risk

LDAP is the protocol applications use to query and bind to AD. It is especially common in non-Microsoft software: source control, CI servers, custom web applications, VPN concentrators and printers.

A simple LDAP bind sends a distinguished name and password to the LDAP server. If the connection is not encrypted, anyone who can observe or redirect the traffic sees the credentials. More importantly, many devices that integrate with AD expose an LDAP configuration page where an administrator enters the server address, a bind account and a password.

![LDAP authentication flow between a user, a network printer, and a domain controller](/images/active-directory/breaching-active-directory/ldap-printer-auth-flow.png)

An LDAP pass-back attack abuses that configuration page. The tester gains access to the device management interface — often because it still uses factory default credentials — and changes the LDAP server address to a host they control. When the device tests the configuration or an authentication attempt occurs, it connects to the attacker instead of the real DC and sends its bind credentials. A listener such as `netcat` or Responder captures the attempt. If the device sends a password, the tester now has a service account; if it refuses to authenticate without encryption, changing the port or connection mode can sometimes force a simple bind.

This is not a sophisticated exploit. It is a design weakness: the device trusts an administrator-supplied server address and transmits reusable domain credentials to it.

## Brute force and password spraying

When a login endpoint accepts domain credentials, weak passwords become an initial-access vector. The safe approach depends on the domain password policy discovered during enumeration. A low lockout threshold makes traditional brute force dangerous; password spraying, which tries one or two common passwords across many accounts, is usually safer.

```bash
crackmapexec ldap <DC-IP> -u users.txt -p '$PASSWORD' --continue-on-success
```

Always check the policy first and throttle attempts. In an authorized test, coordinate with the client so that locked-out service accounts or monitored alerts do not disrupt operations. Spraying works best against predictable seasonal passwords and legacy service accounts.

## Authentication relays

NTLM relay sits between capture and cracking. Instead of cracking the challenge response, the attacker forwards it to another service that accepts NTLM authentication. Relay only works when the target service does not enforce SMB signing or LDAP signing and channel binding, and when the captured authentication is not relayed back to the originating host.

Modern Windows defaults reduce the attack surface, but older servers and appliances still accept unsigned authentication. A relay test should begin with discovery:

```bash
nmap --script=smb2-security-mode.nse -p 445 <SUBNET>
```

Hosts reporting "message signing enabled but not required" are candidates. The tester then disables SMB and HTTP in Responder, captures authentication, and relays it with `ntlmrelayx.py`. Because this technique can modify systems, it belongs in a controlled lab or an explicitly approved engagement scope.

## Detection and prevention

The defensive theme is to remove reusable credentials and unauthenticated fallbacks:

- Disable LLMNR and NBT-NS where possible; if they must remain, enforce strong passwords and network access control.
- Require SMB signing and LDAP signing/channel binding on all domain-joined systems.
- Replace simple LDAP binds with LDAPS and rotate service account credentials regularly.
- Change default credentials on appliances and restrict management interfaces to dedicated management networks.
- Monitor for repeated failed LDAP or SMB authentications, unusual bind accounts and authentication from unexpected source hosts.
- Alert on configuration changes to LDAP settings on printers and other integrated devices.
- Apply MFA to VPN and external authentication paths so a stolen password is not sufficient on its own.

## Key takeaways

NetNTLM and LDAP are not flaws in themselves; the risk comes from how applications integrate with them. The first credential often comes from a forgotten appliance, an unencrypted bind or a password that was never rotated. Test authentication paths end to end, treat captured material as sensitive, and remember that the most valuable finding is usually the one that shows how a single weak integration exposes the whole domain.
