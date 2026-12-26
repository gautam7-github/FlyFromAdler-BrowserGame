---
name: engine-gate
description: Edit stand allocation, Safedock VDGS guidance, jetbridge arms, IGOM 9-stage turnaround, or pushback interlocks.
---

# Gate Engine

Owns `src/model/engines/gate/{index,jetbridge-sub-engine,stand-allocation-sub-engine,turnaround-sub-engine}.ts` and `src/model/engines/03-gate-turnaround/{turnaround-igom-sub,vdgs-marshalling-sub}.ts`.

## Rules
- Installed jetbridges always remain present (`0`, `1`, or `2`); `L2` lags `15%` on extend and leads on retract.
- Enforce wingspan compatibility, MARS adjacent-stand conflict locks, and `300 s` stand release buffers.
- Keep VDGS progression deterministic (`OFF` → `STAND_READY` → `CAPTURE` → `AZIMUTH` → `CLOSING_RATE` → `STOP_OK` / `FAULT_OBST` marshaller fallback).
- Enforce IGOM pushback interlocks (departure slot, bag match, signed loadsheet, slides, doors, ERA clear, no attached bridge/GSE).

## Verify
- `npm run test:slice -- src/model/engines/gate/index.ts` (`tests/engines/gate-engine.test.ts`, `tests/engines/mece-architecture.test.ts`, `tests/realism/stand-sizes-charter-heli.test.ts`).
