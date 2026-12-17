---
title: "TryHackMe Notes: Windows Internals, Processes and the Win32 API"
description: "How a Windows process is built, what its private virtual address space guarantees, and why process injection works through a small set of Win32 API calls."
category: "tryhackme"
date: 2026-12-16
tags: ["tryhackme", "windows-internals", "process-injection"]
featured: false
draft: false
---

Most Windows offensive tooling reduces to a process, an address space and a handful of API calls. These notes cover what the TryHackMe Windows internals and Windows API material taught me about how a process is built, why its memory isolation exists, and why process injection is possible despite it.

## What a process is

A process maintains and represents the execution of a program, and a single application can contain more than one process. Processes are created when an application is executed. Three default processes are worth recognising by name, both as injection targets and as defenders' baselines: `MsMpEng` (Microsoft Defender), `wininit` (keyboard and mouse) and `lsass` (credential storage).

A process has six components: a private virtual address space, the executable image (EXE), open handles, security configuration, a PID, and threads. The address space is the one that decides whether code can be pushed somewhere it will run.

### The private virtual address space

The private virtual address space is a memory illusion the operating system creates for each running program. It makes every program believe it has exclusive access to a vast, contiguous block of memory starting at zero, completely isolated from every other program, which prevents programs from interfering with or spying on each other and keeps the system stable and secure. Behind the scenes the OS keeps a memory map and silently translates the program's virtual addresses into real physical RAM.

For security work the consequence is simple: a virtual address in one process means nothing in another, so a cross-process technique must ask the OS to allocate memory in the target before writing into it. That request is an API call, and that is why injection looks the way it does.

## What the Win32 API is

The Win32 API is the gateway to everything in Windows: files, graphics, devices, processes, the registry. `Kernel32.dll` is the core system library providing access to the fundamental features of Windows. The name misleads — the "kernel" does not mean it runs in kernel mode. It is a user-mode DLL that provides essential system functions and wraps many core OS functions that call into kernel mode on your behalf.

The API is a toolbox with a few large drawers:

- **Base services.** File system (`CreateFile`, `ReadFile`, `WriteFile`), memory (`VirtualAlloc`, `HeapAlloc`), processes and threads (`CreateProcess`, `CreateThread`), registry (`RegGetValue`, `RegSetValue`).
- **User interface services.** Windows, buttons and menus via `CreateWindowEx()`, `CreateMenu()`, `CreateButton`, plus the message loop.
- **GDI.** The original way to draw shapes, text and images: `TextOut()`, `Rectangle()`, `BitBlt()`.
- **Other services.** Networking, sound, security and more.

The message loop deserves a sentence of its own. Windows sends messages to a program for everything: the mouse was clicked (`WM_LBUTTONDOWN`), the window needs painting (`WM_PAINT`), the user pressed a key (`WM_KEYDOWN`), and the program listens and responds. That inversion — the OS driving the code — recurs in the injection techniques that hijack a thread's queue.

## What I learned

Attackers target processes to evade detection and hide malicious code inside legitimate ones. Process injection is the execution of arbitrary code in the address space of a separate live process. It may give access to that process's memory, system and network resources, and possibly elevated privileges, and it masks execution under a legitimate process.

The variants in this material differ mainly in the API sequence that gets code into the target and executed:

- **DLL injection.** Write the path to a DLL into the target's address space with `VirtualAllocEx` and `WriteProcessMemory`, then load it by invoking a new thread, where `CreateRemoteThread` calls `LoadLibrary` — the API responsible for loading the DLL.
- **Portable executable injection.** Copy code — possibly with no file on disk — into the target's address space, then invoke it with `CreateRemoteThread` or additional code such as shellcode. Displacing the code means the payload must remap its memory references.
- **Thread execution hijacking.** Take a handle with calls such as `OpenThread`, then `SuspendThread`, `VirtualAllocEx`, `WriteProcessMemory`, `SetThreadContext` and `ResumeThread` to suspend the thread, write it, realign it to the injected code and resume it.
- **APC injection.** Attach code to a thread's asynchronous procedure call queue with `QueueUserAPC`; queued functions execute when the thread enters an alertable state. A typical target is `LoadLibraryA` pointing at a malicious DLL.
- **TLS callback injection.** Manipulate pointers inside a PE so the process jumps to malicious code before reaching its legitimate entry point. TLS callbacks normally set up or clean up per-thread data, and getting there usually means using another technique such as process hollowing to write the pointers.
- **Ptrace (Linux).** Attach to and modify a running process. The syscall lets a debugger observe and control another process and its threads, including memory and register values: write code into the process and use `PTRACE_SETREGS` to redirect the next instruction, or `PTRACE_POKETEXT` / `PTRACE_POKEDATA` to copy data to a chosen address.
- **Proc memory (Linux).** Enumerate memory through `/proc/[pid]` and craft a return-oriented programming payload from available gadgets. Address space layout randomisation hides offsets and gadgets, so the `/proc/[pid]` mappings are read first; the target's stack is then overwritten with `dd` using those mappings.
- **Extra Window Memory (EWM) injection.** Code execution via window memory. These notes stop at the definition, so this one stays on the revisit list.

## Key takeaways

- A process is an address space, an image, handles, a token, a PID and threads; injection is about getting code into a supported memory area of another live process.
- The private virtual address space is the isolation control injection circumvents, which is why cross-process work needs `VirtualAllocEx` and `WriteProcessMemory` rather than a plain write.
- Almost every Windows technique is the same three verbs — allocate in the target, write it, execute it — with `CreateRemoteThread`, `QueueUserAPC`, `SetThreadContext` or TLS pointers as the execution step.
- Defensively, injection is a behaviour: allocate-write-execute in another process is visible.
