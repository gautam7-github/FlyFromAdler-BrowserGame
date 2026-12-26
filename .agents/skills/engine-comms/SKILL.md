---
name: engine-comms
description: Edit half-duplex VHF radio queueing, readback timing, blocked transmissions, or controller speech playback.
---

# Communications Engine

Owns `src/model/engines/comms-engine.ts` (model) and `src/controller/audio/{vhf-radio,audio}.ts` (controller playback).

## Rules
- Keep `comms-engine.ts` strictly DOM-free and Web-Audio-free; browser speech synthesis lives only in `src/controller/audio/`.
- Preserve half-duplex VHF contention (`vhfBusyUntil`), `READBACK_CHECK` flow, pilot pause, and crew prep delays before command execution.
- Keep radio log arrays bounded (no unbounded growth over multi-hour shifts).

## Verify
- `npm run test:slice -- src/model/engines/comms-engine.ts` (`tests/engines/vhf-radio.test.ts`, `tests/legacy/frago-pack-radio.test.ts`).
