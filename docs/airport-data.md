# Airport Chart Provenance

Public aeronautical sources used to inform schematic game airport geometry. None of the fictional airports, stand identifiers, airlines, or routes in this repository are operational data or suitable for real-world navigation.

## Cedar Quay Regional Airport (`CEDAR`) — KSAN Inspiration

- **Reference aerodrome:** San Diego International Airport (`KSAN`, Lindbergh Field), San Diego, California, USA.
- **Publisher / sources:**
  - FAA Chart Supplement / Airport Diagram data via AirNav: https://www.airnav.com/airport/KSAN
  - AOPA Airport Directory (`KSAN` overview): https://www.aopa.org/destinations/airports/KSAN/details
- **Verified public dimensions adapted:**
  - Single runway `09/27`: `9,401 ft × 200 ft` (`2,865 m × 61 m`).
  - Runway `27` displaced threshold: `1,810 ft` (`552 m`), `TORA = 2,865 m`, `LDA = 2,313 m`, steeper `3.5°` approach glide angle (urban obstacle clearance).
  - Runway `09` displaced threshold: `1,000 ft` (`305 m`), `TORA = 2,524 m` (`8,280 ft`), `LDA = 2,219 m` (`7,280 ft`), `3.0°` glide angle.
  - Field elevation `17 ft` MSL; schematic `variation: 0°` keeps horizontal canvas `trueDeg: 270/90` aligned to Runway `27/09` (real KSAN magnetic variation is `11° E`, true `~286°/106°`).
  - South-side parallel Taxiway `B` (`B1`–`B10`) serving `Terminal 2` (west) and `Terminal 1` (east) with bay/harbor waterfront south and urban hills north-east.
- **Schematic game adaptations (fictional):**
  - Named **Cedar Quay Regional Airport (`CEDAR`)** with fictional `FAA` callsigns, airlines (`CLV`, `NRD`, `NLD`, `ALB`, `TRN`, `CHX`), routes, and `CEDAR-RFFS` / `DEPOT-1` support facilities.
  - Simplified gate layout (`10` small `S01`–`S10`, `5` medium `M01`–`M05`, `1` large `L01` at `Terminal 2` West; zero helipads).
  - Taxiway `B` connector geometry, `APRON` (`80 m` setback), curved `PUSHBACK_ARC`s, and diagonal NW lead-outs are schematic game coordinates validated by `npm run validate:airports`.
  - North-side Taxiway `C` is intentionally omitted to avoid unrequested single-runway crossing deadlocks.
