---
name: engine-tcas
description: Edit TCAS II v7.1 sensitivity levels, TA/RA advisories, inhibitions, multi-intruder resolution, or recovery.
---

# TCAS Engine

Owns `src/model/brain/tcas.ts`.

## Rules
- Evaluate pairs deterministically at `4 Hz` using the higher sensitivity level (`SL 1–7`), `DMOD`, `ZTHR`, and `ALIM`.
- Inhibit all RAs below `1,000 ft AGL` and descend RAs below `1,450 ft AGL`; keep rotorcraft (`H135`, `AW139`, `S92`) TA-only.
- Apply `5.0 s` initial lag, `2.5 s` reversal/increase dwell, `0.25g`/`0.35g` accel, and `C172` `1,000 fpm` descent cap.
- Preserve `CLEAR_OF_CONFLICT` recovery even when transitioning through low-altitude RA-to-TA inhibit boundaries; trigger go-around if final deviates `> 450 ft` (`> 200 ft` `< 4 NM`).

## Verify
- `npm run test:slice -- src/model/brain/tcas.ts` (`tests/realism/tcas.test.ts`, `tests/realism/deadlock-and-state-fixes.test.ts`).
