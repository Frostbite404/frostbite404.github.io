---
title: "CAN Bus Fundamentals for Security Testing"
description: "A practical primer on CAN frames, higher-layer automotive protocols, and building an isolated virtual bench for security testing."
category: "car-hacking"
date: 2026-09-03
tags: ["can-bus", "automotive", "icsim"]
featured: true
draft: false
---

Modern vehicles are networks on wheels: a mid-range car can contain dozens of electronic control units (ECUs) that exchange state continuously. The Controller Area Network (CAN) is the fieldbus that makes this possible without point-to-point wiring. For a security tester, CAN is interesting because it was engineered for reliability and cost rather than authentication: frames are broadcast, carry no sender identity, and classic CAN has no cryptography.

## Overview

Bosch developed CAN in 1986 to simplify vehicle wiring, and it became the ISO 11898 standard in 1993. CAN FD followed in 2012 with larger payloads and higher data rates. The design won because it is cheap, supports centralized diagnostics, tolerates electrical noise, arbitrates by message priority, and lets new nodes join a bus easily. It also runs in trucks, ships, industrial systems, and drones. The security consequence is simple: every node sees every frame, and nothing proves who transmitted it.

## How it works

At the physical layer, CAN uses a twisted pair: CAN-High and CAN-Low. In the recessive state both lines sit near 2.5 V. A dominant bit pulls CAN-High toward 3.5 V and CAN-Low toward 1.5 V. The receiver reads the difference, canceling noise that appears on both wires. The bus behaves like a wired-AND: dominant bits overwrite recessive ones, which is how lower numeric identifiers win arbitration without collisions.

A classic data frame contains:

- **SOF** — start of frame.
- **Arbitration field** — identifier plus the Remote Transmission Request (RTR) bit.
- **Control field** — Identifier Extension (IDE) bit and Data Length Code (DLC).
- **Data** — 0–8 bytes in classic CAN, up to 64 in CAN FD.
- **CRC** — integrity check across the frame.
- **ACK slot** — receivers acknowledge a valid CRC.
- **EOF** — end of frame.

![CAN frame anatomy showing the identifier, control, data, CRC, acknowledgement, and end-of-frame fields](/images/car-hacking/can-bus-fundamentals/can-frame-anatomy.png)

For logging, only the identifier, DLC, and data bytes matter. A typical `candump` line looks like this:

```text
  can0  123   [8]  01 02 03 04 05 06 07 08
```

The identifier is the message handle. What the payload means — road speed, steering angle, door state — comes from a manufacturer database (often a DBC file) or from correlating frames with observable behavior.

Standard frames use an 11-bit identifier. Extended frames use 29 bits split into an 11-bit base and an 18-bit extension. In extended frames, the Substitute Remote Request (SRR) bit occupies the RTR position, and IDE tells receivers which format follows. Standard identifiers allow 2,048 values; extended identifiers allow roughly 536 million.

![Comparison of standard 11-bit and extended 29-bit CAN frame layouts](/images/car-hacking/can-bus-fundamentals/standard-vs-extended-frames.png)

## Higher-layer protocols

CAN defines delivery, not meaning. ISO-TP (ISO 15765-2) segments long diagnostic messages into single, first, and consecutive frames, while flow-control frames manage pacing. It is the transport underneath Unified Diagnostic Services (UDS, ISO 14229) and much of OBD-II.

![ISO-TP segmentation, frame types, and its use by UDS and OBD-II](/images/car-hacking/can-bus-fundamentals/iso-tp-segmentation.png)

CANopen is an application-layer standard from CAN in Automation (CiA DS-301) common in industrial automation. It defines device profiles, an object dictionary, and network management states, telling each node what the bytes mean.

GMLAN is General Motors' proprietary CAN-based architecture. It splits the vehicle into buses at different speeds and uses a central gateway to route messages between them, with power management and diagnostics. That gateway is also a security boundary: traffic does not flow freely from infotainment into safety-critical systems.

![GMLAN multi-bus architecture, message categories, and diagnostic tooling](/images/car-hacking/can-bus-fundamentals/gmlan-architecture.png)

SAE J1850 predates CAN's dominance in North America. PWM ran at 41.6 kbps over a two-wire differential pair, mainly at Ford. VPW ran at 10.4 kbps over a single wire, mainly at GM and Chrysler. J1850 was reachable through OBD-II pins 2 and 10 (PWM) or pin 2 (VPW), and has largely been replaced by CAN.

![SAE J1850 PWM and VPW variants, waveforms, and OBD-II connector pins](/images/car-hacking/can-bus-fundamentals/sae-j1850-pwm-vpw.png)

## Building an isolated bench

Never learn CAN injection on a customer vehicle. A virtual bus costs nothing and lets you break things safely:

```bash
sudo modprobe vcan
sudo ip link add dev vcan0 type vcan
sudo ip link set up vcan0
```

```bash
git clone https://github.com/zombieCraig/ICSim.git
cd ICSim
make
./icsim vcan0
```

Run the control panel in a second terminal with `./controls vcan0`. The `can-utils` package supplies the rest: `candump`, `cansend`, `canplayer`, and `cansniffer`. For physical work, use a SocketCAN-compatible USB-CAN adapter and an OBD-II breakout. On most post-2008 vehicles, CAN-High and CAN-Low appear on OBD-II pins 6 and 14, with the differential pair near 2.5 V at rest. Verify the pinout first, because probing the wrong pins can damage equipment.

## Walkthrough: read before you write

Start a capture and leave the simulator untouched for a few seconds:

```bash
candump -l vcan0
```

You should see stable identifiers with changing counter bytes. Press a control — a turn signal or door lock — and watch which identifier and byte positions change. Repeat the action in both directions to confirm causality. Save the log and review it in Wireshark or SavvyCAN. Only after you have a baseline should you transmit anything, and only on your own bench. The companion writeup covers replay and payload modification in detail.

## Detection and prevention

Because classic CAN is unauthenticated and broadcast, defenses live above it. Modern architectures use gateways for segmentation, SecOC for authentication, freshness counters to reject stale frames, UDS SecurityAccess for privileged diagnostics, secure boot, and hardware security modules for keys. None of these is universal. Document the topology, capture a baseline, and never transmit on a vehicle you do not own or have written authorization to test.

## Key takeaways

- CAN is a broadcast, priority-arbitrated fieldbus with no built-in sender authentication.
- The identifier, DLC, and data bytes are the practical unit of analysis.
- ISO-TP, UDS, CANopen, GMLAN, and J1850 each add their own semantics and attack surface.
- SocketCAN plus ICSim gives you a safe, repeatable bench.
- Capture and correlate normal traffic before sending a single frame.
