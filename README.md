# Karmester

AI-modellfüggetlen, többprojektet kezelő fejlesztésirányító és fejlesztés-végrehajtó platform.

## Projektállapot
- **Dokumentáció:** 0.3.1
- **Fejlesztés:** M00 – fejlesztési alapozás folyamatban
- **Repository:** `zsopro/Karmester_rep`
- **Aktív fejlesztési ág:** `sajat_1`
- **Main:** felhasználói kifejezett engedély nélkül nem módosítható.

## Interaktív demó
**Élő demó:** https://zsopro.github.io/Karmester_rep/

A demó a `sajat_1` ágról automatikusan épül és publikálódik GitHub Pages segítségével. A képernyők, a beállítások és az információs ablakok kipróbálhatók; az adatok jelenleg szemléltető jellegűek. Lásd a [Demó használati útmutatót](DEMO_GUIDE.md).

## Technológiai alap
Az ADR-0001 jóváhagyott iránya: TypeScript, pnpm workspaces, React + Vite, Node.js + Fastify, PostgreSQL, Vitest és GitHub Actions. A Drizzle/Prisma, Zod/TypeBox és Redis/BullMQ részleteket célzott prototípusokkal véglegesítjük.

## Monorepo szerkezet
- `apps/web` – React + Vite frontend.
- `apps/api` – Fastify API.
- `packages/contracts` – közös Zod-alapú szerződések.

## Helyi fejlesztés
Követelmény: Node.js 22+, pnpm 10.

```bash
corepack enable
pnpm install
pnpm dev:web
```

Az API külön terminálból:

```bash
pnpm dev:api
```

- Frontend: http://127.0.0.1:5173/Karmester_rep/
- API liveness: http://127.0.0.1:3001/health/live

## Ellenőrzések
```bash
pnpm typecheck
pnpm build
```

A kezdeti GitHub Actions pipeline a typecheck és build ellenőrzést végzi. A lockfile-alapú reprodukálható telepítés, lint, teszt, adatbázis- és tenantizolációs prototípus még M00 feladat; ezek teljesülését nem tekintjük késznek addig, amíg ténylegesen nem futottak le.

## Dokumentációs térkép
- [00 – Project Master Specification](00_PROJECT_MASTER_SPECIFICATION.md)
- [01 – Target Architecture](01_TARGET_ARCHITECTURE.md)
- [02 – Workflows and Data Flows](02_WORKFLOWS_AND_DATA_FLOWS.md)
- [03 – Data Model and Traceability](03_DATA_MODEL_AND_TRACEABILITY.md)
- [04 – Agent, Skill and Orchestration](04_AGENT_SKILL_AND_ORCHESTRATION.md)
- [05 – Verification and Recovery](05_VERIFICATION_AND_RECOVERY.md)
- [06 – Security and Tenant Isolation](06_SECURITY_AND_TENANT_ISOLATION.md)
- [07 – Dashboard and Operations](07_DASHBOARD_AND_OPERATIONS.md)
- [08 – Technology Decisions](08_TECHNOLOGY_DECISIONS.md)
- [09 – Risks and Open Decisions](09_RISKS_AND_OPEN_DECISIONS.md)
- [10 – Implementation Roadmap](10_IMPLEMENTATION_ROADMAP.md)
- [12 – Architecture Audit](12_ARCHITECTURE_AUDIT_AND_LAYER_FINALIZATION.md)
- [ADR-0001 – Application Stack](docs/adr/ADR-0001-APPLICATION-STACK.md)
- [M00 – Development Foundation](M00_DEVELOPMENT_FOUNDATION.md)
- [Project Execution State](PROJECT_EXECUTION_STATE.md)

## Fejlesztési alapelvek
- A teljes Karmester képességkészletére fejlesztünk; a szakaszok a megvalósítás sorrendjét határozzák meg.
- Minden fejlesztés a `sajat_1` ágon történik.
- A `main` ág érintetlen marad, amíg a tulajdonos másként nem rendelkezik.
- Minimális szükséges kód, maximális érthetőség és ellenőrizhetőség.
- A kód célját, invariánsait, szerződéseit, mellékhatásait és bővítési pontjait pontosan kommentelni kell.
- Minden automatikus javítás után kötelező az újratesztelés, értékelés és naplózás.
