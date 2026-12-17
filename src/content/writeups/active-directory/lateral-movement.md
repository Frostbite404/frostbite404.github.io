---
title: "Lateral Movement in Active Directory"
description: "The mechanics behind PsExec, WinRM, and service-based remote execution, plus how defenders can spot and stop them."
category: "active-directory"
date: 2026-03-18
tags: ["active-directory", "lateral-movement", "psexec"]
featured: false
draft: false
---

Lateral movement is the bridge between a single compromised host and control of the environment. Once an attacker has credentials or hashes, the question becomes where those credentials are valid and which execution method reaches the next host safely. In Active Directory, the answer is usually some combination of SMB, WinRM, RPC and RDP.

## Overview

The simplest form of lateral movement is to log in with an administrative protocol: RDP, SSH, VNC or WinRM. This can blend in surprisingly well if the account and source host make sense. An IT administrator connecting from a management workstation to a server is normal; a marketing workstation connecting to a development server with a local administrator account is not. Good operators think about plausibility as much as capability.

Most techniques in this article require local administrator rights on the target. The interesting differences are in what artifacts they leave, which protocols they use and whether the account's token is filtered by User Account Control.

## Local versus domain accounts and UAC

There are two broad ways an account becomes a local administrator:

- A local account that belongs to the target's local Administrators group.
- A domain account that has been added to the target's local Administrators group.

UAC treats these differently for remote access. By default, a local administrator account that is not the built-in Administrator is logged on with a filtered, medium-integrity token when accessed remotely over SMB or WinRM. Administrative tasks then fail even though the account is in the local Administrators group. The built-in Administrator account (RID 500) is exempt by default, and the `LocalAccountTokenFilterPolicy` registry value can disable the filtering for other local accounts — a setting attackers look for because it re-enables remote administration with local accounts.

Domain accounts added to the local Administrators group are generally not subject to this remote filtering, which is one reason why over-delegated domain groups are valuable. Before planning lateral movement, determine whether the credential is local or domain and test access with a harmless command.

## PsExec mechanics

PsExec is a Sysinternals utility that runs a process on a remote host. It works over SMB and only requires administrative access.

The flow looks like this:

1. Connect to the target's `ADMIN$` share and upload a service executable.
2. Contact the Service Control Manager and create a service that points to the uploaded binary.
3. Create named pipes to carry stdin, stdout and stderr.
4. Start the service, execute the command, then remove the service and binary.

![PsExec uploads a service binary, creates a service, and communicates over a named pipe](/images/active-directory/lateral-movement/psexec-mechanics.png)

A typical invocation on Windows looks like:

```powershell
psexec64.exe \\<HOST> -u LAB\user -p $PASSWORD -i cmd.exe
```

From Linux, Impacket's `psexec.py` implements the same idea:

```bash
psexec.py 'corp.local/user:$PASSWORD@<HOST>'
```

The technique is reliable but noisy. It creates a service, writes a binary to disk and opens a named pipe, all of which are visible to defenders and EDR. Alternative variants such as `smbexec` and `wmiexec` avoid some artifacts but introduce others.

## WinRM

Windows Remote Management is a web-based protocol that exposes PowerShell remoting. It is enabled by default on many Windows Server installations, which makes it an attractive target. It listens on TCP 5985 (HTTP) and 5986 (HTTPS), and access requires membership in the Remote Management Users group or local administrator rights.

From Windows, `winrs` provides a simple remote shell:

```powershell
winrs.exe -u:LAB\user -p:$PASSWORD -r:<HOST> cmd
```

PowerShell remoting uses a credential object:

```powershell
$password = ConvertTo-SecureString '$PASSWORD' -AsPlainText -Force
$credential = New-Object System.Management.Automation.PSCredential('LAB\user', $password)

Enter-PSSession -ComputerName <HOST> -Credential $credential
Invoke-Command -ComputerName <HOST> -Credential $credential -ScriptBlock { whoami }
```

On Linux, Evil-WinRM provides an interactive shell with upload and download support:

```bash
evil-winrm -i <HOST> -u user -p '$PASSWORD'
```

WinRM uses a legitimate management channel but still generates authentication and PowerShell telemetry.

## Service creation with sc

The Service Control Manager can also be driven directly. This requires administrator rights and RPC access over TCP 135 and the dynamic RPC range, or RPC over SMB named pipes on 445/139.

```powershell
sc.exe \\<HOST> create UpdaterSvc binPath= "cmd.exe /c whoami > C:\Windows\Temp\out.txt"
sc.exe \\<HOST> start UpdaterSvc
sc.exe \\<HOST> delete UpdaterSvc
```

This uses the same primitive as PsExec and is useful when PsExec is blocked.

## WMI and RDP

WMI execution uses DCOM over TCP 135 and dynamic ports. It can spawn processes on a remote host with administrative credentials:

```powershell
wmic /node:<HOST> process call create "cmd.exe /c whoami"
```

RDP on TCP 3389 is the most visible option and often the most operationally useful because it provides an interactive desktop. It is also the easiest to detect through source-destination pairs, working hours and account behavior.

## Detection and prevention

Lateral movement creates a trail across multiple telemetry sources:

- **Service creation** — event ID 7045 and Sysmon event ID 1 or 13, especially with random names or binaries in unusual paths.
- **Named pipes** — pipes such as `\pipe\psexesvc` are strong indicators.
- **Remote logons** — event IDs 4624 (logon type 3 and 10) and 4672 across unusual account and host pairs.
- **PowerShell** — script block logging and WinRM operational logs expose remote commands.

Defensive controls include:

- Remove unnecessary local administrator rights and use LAPS for unique local passwords.
- Tier administrative accounts so that workstation admins cannot log on to servers, and server admins cannot log on to DCs.
- Restrict WinRM and SMB to management networks, and enforce SMB signing.
- Enable Credential Guard and Protected Users for high-value accounts.
- Monitor service creation and named pipes at the endpoint, not just at the network edge.

## Key takeaways

Lateral movement is less about a particular tool and more about credential reuse and trust. PsExec, WinRM, `sc` and WMI are all legitimate administration mechanisms; the difference between administration and attack is authorization, context and intent. Understand the authentication and UAC details, choose the quietest method that meets the objective, and assume every remote execution leaves evidence that a mature blue team can find.
