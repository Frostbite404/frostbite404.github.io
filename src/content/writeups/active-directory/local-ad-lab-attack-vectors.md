---
title: "Local AD Lab: Attack Vectors and Tooling"
description: "Building a small Active Directory lab to reproduce LLMNR poisoning, NetNTLM capture, and SMB signing weaknesses safely."
category: "active-directory"
date: 2026-03-20
tags: ["active-directory", "llmnr", "responder", "lab"]
featured: false
draft: false
---

A small home lab is one of the best ways to understand Active Directory attacks. With one domain controller and two workstations you can reproduce most identity-focused techniques, watch the traffic, and learn which default settings make them possible. This writeup covers a lab built around an isolated subnet, plus the LLMNR, NetNTLM and SMB signing weaknesses I tested and the defenses that close them.

## Overview

The lab topology is deliberately simple:

```text
10.10.10.0/24
├── DC01        (corp.local domain controller)
├── WS01        (workstation, standard user)
├── WS02        (workstation, standard user)
└── Kali        (attacker, isolated from production)
```

The domain controller provides DNS, Kerberos and LDAP. Both workstations are domain-joined, and one user account belongs to the local Administrators group on a workstation to simulate realistic over-delegation. The lab is fully isolated; no attack traffic leaves the virtual network. Any credentials or hashes generated during testing are treated as sensitive and are not reproduced here.

The exercise also checked which older attack techniques still work against modern defaults and which have been mitigated by configuration changes.

## LLMNR and NBT-NS poisoning

Link-Local Multicast Name Resolution (LLMNR) is a fallback protocol. When DNS cannot resolve a name, a Windows host asks the local subnet whether anyone knows the name. NBT-NS performs the same role for older NetBIOS name resolution. Both protocols trust any host that answers, and the response can direct the victim to an attacker-controlled system.

The weakness is not that the protocols exist; it is that they authenticate. When a user mistypes a share path, opens a shortcut to a missing host, or an application requests a stale name, the victim sends a NetNTLM challenge response to the responder. The attacker cannot use the response directly against most services, but can crack it offline if the password is weak.

![LLMNR poisoning: a victim asks the network for a hostname and an attacker answers, capturing the authentication response](/images/active-directory/local-ad-lab-attack-vectors/llmnr-poisoning-flow.png)

In the lab, Responder runs on the Kali host:

```bash
sudo responder -I eth0 -wdv
```

With the listener running, I triggered name resolution from a workstation by opening a file explorer path to a non-existent host on the same subnet. The workstation broadcast the name, Responder answered, and the console printed the captured NetNTLMv2 exchange. The captured hash was written to a local file, cracked with a lab wordlist, and deleted afterwards:

```bash
hashcat -m 5600 capture.txt /usr/share/wordlists/rockyou.txt
```

The password was recovered because it was weak, not because NTLM itself is broken. A long, unique password makes the captured response far less useful, and the capture still depends on a user or application resolving an attacker-controlled name.

## SMB signing discovery

SMB signing prevents an attacker from relaying captured authentication to another SMB host. It can be required, enabled but not required, or disabled. Nmap reports the signing state without exploiting anything:

```bash
nmap --script=smb2-security-mode.nse -p 445 10.10.10.0/24
```

In the lab, the domain controller reported "message signing enabled and required", while the workstations reported "message signing enabled but not required". That difference is the important finding: unsigned or not-required signing on a workstation makes it a potential relay target if the right authentication can be captured.

## SMB relay attempt and why it failed

SMB relay forwards captured authentication to another host instead of cracking it. The conditions are strict: SMB signing must not be required on the target, the captured authentication must not come from the same host being relayed to, and the captured account must have local administrator rights on the target.

In this lab the relay attempt against a Windows 11 workstation did not succeed. The modern SMB2 defaults and signing behavior on that system prevented the capture from being relayed successfully. That outcome is a useful lesson: a scan that shows signing is not required does not automatically mean relay will work. The protocol version, the account's privileges and the target's configuration all matter, and every hypothesis needs validation.

The same caution applies to tool output. A green "success" line from an authentication tool is not proof of access; confirm with a command that reads or changes something you control, and only on hosts that are explicitly in scope.

## IPv6 and DNS takeover

A closely related vector abuses IPv6 autoconfiguration. Most networks do not use IPv6 but leave it enabled on hosts. A rogue DHCPv6 or router advertisement can give victims an attacker-controlled DNS server; combined with WPAD or name-resolution quirks, that can redirect authentication and web traffic.

This is a network-level attack and needs careful authorization, because a misconfigured rogue advertisement can disrupt connectivity. Defenses are straightforward: disable IPv6 where it is not used, block router advertisements and DHCPv6 at the access layer, and disable WPAD unless it is explicitly required and secured.

## Detection and prevention

The lab reinforces a few durable controls:

- Disable LLMNR and NBT-NS through Group Policy. If they must remain, enforce network access control and segment untrusted devices.
- Require SMB signing on all domain-joined systems, including workstations, not just servers.
- Enforce long, unique passwords and eliminate shared local administrator passwords. LAPS or Windows LAPS helps.
- Monitor for name-resolution poisoning: unexpected LLMNR/NBT-NS responders, bursts of authentication failures and unusual SMB connections.
- Alert on SMB relay indicators such as authentication from an unexpected source or NTLM logons immediately after a captured challenge.
- Segment the network and restrict which hosts can talk to domain controllers.
- Keep the lab isolated. Never bridge attack traffic into a production network.

## Key takeaways

Legacy name-resolution protocols and weak SMB signing remain relevant because flat networks and permissive defaults are still common. The attack chain is easy to understand in a lab: a failed name lookup becomes a captured NetNTLM response, and a weak password turns that response into a credential. The defense chain is equally clear: remove the fallback protocols, require signing, use strong credentials and watch the network for unexpected responders.
