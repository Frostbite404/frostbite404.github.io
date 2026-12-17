---
title: "TryHackMe Notes: Active Directory Fundamentals and Initial Access"
description: "What Active Directory is, how its physical and logical parts fit together, and the authentication and remote-execution paths that turn a directory into an attack surface."
category: "tryhackme"
date: 2026-12-16
tags: ["tryhackme", "active-directory", "initial-access"]
featured: false
draft: false
---

Active Directory is the identity layer of most Windows networks, so it is worth understanding why the directory is a target before touching a tool. These notes summarise the TryHackMe Active Directory material: what the directory is, how it is laid out, how clients authenticate, and how a credential turns into execution on another host.

## What Active Directory is

At its core AD is a directory: a store of objects such as users, computers, groups, printers and services. The usual analogy is a phone book for Windows. Authentication runs on Kerberos tickets, and non-Windows equipment — Linux hosts, firewalls, network appliances — can authenticate too, via LDAP or RADIUS.

A Windows domain is a group of users and computers administered as one unit, centralising administration in a single repository; the server running the directory service is the Domain Controller (DC). AD is the most widely used identity management service in the world, and it is attacked by abusing features, trusts and components rather than by finding a patchable exploit. Nothing described here is a privilege escalation bug.

### Physical components

**Domain controllers.** A DC is a server with the AD DS role promoted to domain controller. It hosts a copy of the directory store, provides authentication and authorisation, replicates changes to other DCs in the domain and forest, and is where administrative access to accounts and network resources lives.

**The AD DS data store.** It holds directory information about users, services and applications in the `Ntds.dit` database, stored by default under `%SystemRoot%\NTDS` on every DC and reachable only through domain controller processes and protocols. Because it holds the domain's password material, it sits at the end of nearly every attack path.

### Logical components

The AD DS schema defines the object types available. A domain is also three boundaries at once: administrative, for applying policy; replication, between DCs; and authentication and authorisation, limiting how far access reaches.

## What I learned

### Authentication paths that lead into AD

**NTLM.** NTLM is the suite of protocols used to authenticate a user's identity in AD; the challenge-response variant, NetNTLM, is what shows up on the wire, used heavily by services that can also end up exposed to the internet. The application never validates the password itself: it forwards the authentication material to a DC as a challenge and, if the exchange completes, treats the user as authenticated. Credentials therefore only ever need to live on a DC, which keeps them centralised — but a captured challenge and response is reusable.

**LDAP.** Conceptually similar, but the path taken by third-party, non-Microsoft systems integrating with AD: GitLab, Jenkins, custom web applications, printers and VPNs. Every integration is another place where directory credentials are configured, and therefore another place they can be read or redirected.

**LDAP pass-back.** When a device's LDAP configuration is reachable, the LDAP server parameter can be changed. A network printer's web interface is the classic example, and its management credentials are frequently left at vendor defaults. Point the LDAP server setting at a host you control and the device connects back with the credentials it was configured to use. A rarely-updated peripheral on default management credentials is a credential disclosure waiting to happen.

**Brute-force and spraying.** The remaining path is attacking the login itself. The attack is only as good as the wordlist, and targeted wordlists beat generic ones. `cewl` crawls a website and extracts keywords to build one: `-w` writes output to a file, `-m 5` keeps words of five characters or more, and `-d 5` sets crawl depth (default 2).

```bash
cewl -w list.txt -m 5 -d 5 http://<TARGET-HOST>
```

### Getting from a credential to another host

Lateral movement is about moving around a network once credentials broader than the first foothold have been obtained. The simplest version uses ordinary administrative protocols — RDP, WinRM, VNC, SSH — while keeping behaviour plausible: an IT admin connecting to a web server over RDP is unremarkable, the same local admin account connecting from a marketing workstation to a development server is not.

**UAC and local administrators.** UAC restricts local administrators, excluding the built-in Administrator: a local admin connecting remotely gets a filtered, medium-integrity token, so Windows denies administrative actions over RPC, SMB or WinRM, while an interactive RDP session works. Domain accounts in the local Administrators group behave differently again — which is why those three account types are distinct cases when planning a hop.

**PsExec.** TCP 445, requires Administrators. It connects to the `ADMIN$` share and uploads a service binary, contacts the Service Control Manager to create and run a service named `PSEXESVC` pointing at that binary, and creates named pipes to carry stdin, stdout and stderr.

```powershell
psexec64.exe \\<TARGET> -u <DOMAIN>\<USER> -p <PASSWORD> -i cmd.exe
```

**WinRM.** TCP 5985 for HTTP and 5986 for HTTPS, requiring Remote Management Users. It is a web-based protocol for sending PowerShell to Windows hosts, and most Server installations enable it by default.

```powershell
winrs.exe -u:<USER> -p:<PASSWORD> -r:<TARGET> cmd
```

From PowerShell, credentials must be wrapped in a `PSCredential` object before they can be used:

```powershell
$secure = ConvertTo-SecureString '<PASSWORD>' -AsPlainText -Force
$cred = New-Object System.Management.Automation.PSCredential '<USER>', $secure

Enter-PSSession -ComputerName <TARGET> -Credential $cred
Invoke-Command -ComputerName <TARGET> -Credential $cred -ScriptBlock { whoami }
```

**Service creation with `sc`.** Administrator rights, over DCE/RPC on 135 with the dynamic range, or RPC over SMB named pipes on 445 and 139. It drives the same Service Control Manager primitive as PsExec without the file drop.

## Key takeaways

- AD centralises identity, so a foothold in one place is a foothold everywhere, and every serious path ends at the directory store on a DC.
- The authentication paths differ in where credentials are cached: NTLM forwards a challenge, LDAP binds with a plaintext password, and appliances on default management credentials can be tricked into revealing a bind.
- The noisy part of lateral movement is the protocol; the quiet part is the account, host and time you choose.
- UAC makes local and domain admin credentials behave differently remotely; verify which one you hold before planning a hop.
- None of these techniques exploits a bug — they all use the directory as designed.
