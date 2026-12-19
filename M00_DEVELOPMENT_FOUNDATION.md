# M00 – Fejlesztési alap és platformkeret

**Szakaszazonosító:** M00
**Állapot:** IN_PROGRESS
**Cél:** a Karmester későbbi fejlesztéséhez biztonságos, reprodukálható, mérhető és bővíthető fejlesztési alap.

## Elfogadott alapstack
Az ADR-0001 felhasználói jóváhagyást kapott: TypeScript, pnpm workspaces, React + Vite, Node.js + Fastify, PostgreSQL, Vitest és GitHub Actions. A még nyitott technológiai részletek külön prototípussal és döntési jegyzőkönyvvel zárhatók le.

## Elkészült első megvalósítási szelet
- [x] pnpm workspaces gyökérkonfiguráció és közös TypeScript-alapkonfiguráció.
- [x] `apps/web` – React + Vite kezdőalkalmazás.
- [x] `apps/api` – Fastify API és liveness végpont.
- [x] `packages/contracts` – első közös Zod-séma.
- [x] API konstrukció és bootstrap szétválasztása: a teszt nem indít hálózati listenert.
- [x] API liveness unit teszt.
- [x] Shared health contract pozitív és negatív teszt.
- [x] CI: dependency install, typecheck, unit/contract tests, build.
- [ ] Lockfile és tiszta checkoutból reprodukálható frozen install.

## CI-bizonyíték
- Sikeres GitHub Actions run: [50478054515](https://github.com/zsopro/Karmester_rep/actions/runs/50478054515)
- Vizsgált commit: `6a9d05019e56a4833f2d0a401330b128907a36eb`
- Eredmény: install, typecheck, unit/contract tests és build mind sikeres.
- A pipeline jelenleg `pnpm install --no-frozen-lockfile` parancsot használ; a lockfile még hiányzik.

## M00 feladatok

### TASK-M00-001 – Repository- és branch policy
- [x] Repository és aktív ág rögzítése.
- [x] Main ág tiltott műveleteinek dokumentálása.
- [ ] Branch policy automatizált ellenőrzése.

### TASK-M00-002 – Technológiai döntés és ADR
- [x] Alap technológiai irány felhasználói jóváhagyása (ADR-0001).
- [ ] Drizzle/Prisma és adat-hozzáférési prototípus.
- [ ] PostgreSQL migráció, tranzakció és RLS tenant-scope bizonyítása.
- [ ] Queue/worker retry, idempotencia és shutdown prototípus.

### TASK-M00-003 – Moduláris projektstruktúra
- [x] Monorepo gyökér és workspace-csomagok.
- [x] Első shared contracts package.
- [ ] L0–L9 modulhatárok és importszabályok automatizálása.

### TASK-M00-004 – Konfiguráció és környezet
- [x] API alap környezeti változó mintafájlja.
- [ ] Központi, sémaellenőrzött konfiguráció.
- [ ] Secret reference és redaction szabály.
- [ ] Hibás/hiányos konfiguráció negatív tesztje.

### TASK-M00-005 – CI, lint, typecheck, test és build
- [x] Typecheck.
- [x] API és shared contract unit tesztek.
- [x] Build.
- [ ] Lint és formázás.
- [ ] Lockfile/frozen install.
- [ ] Branch policy ellenőrzés.

### TASK-M00-006 – Audit, log, trace és hibakezelés
- [ ] Strukturált log.
- [ ] Request/correlation ID.
- [ ] Audit és normál log elkülönítése.
- [ ] PII/secret redaction.
- [ ] Egységes hibaszerződés.

### TASK-M00-007 – Fejlesztői dokumentáció
- [x] Fejlesztési szabályzat.
- [x] Branch policy.
- [x] Kezdeti telepítési és indítási útmutató.
- [ ] Modul- és kódkommentelési útmutató.

### TASK-M00-008 – M00 ellenőrzés és elfogadás
- [x] CI első teljes (install/typecheck/test/build) futása sikeres.
- [ ] Tiszta checkout frozen install.
- [ ] DB/migráció és tenant-scope prototípus.
- [ ] Konfigurációs negatív teszt.
- [ ] Secret/log ellenőrzés.
- [ ] Függőségi szabály teszt.
- [ ] M00 lezáró jegyzőkönyv.

## Elfogadási kapu
M00 csak akkor zárható le, ha a lockfile-alapú tiszta telepítés, lint, typecheck, unit/contract tesztek, build, konfigurációs negatív teszt, DB/migráció/tenant-scope prototípus és audit/trace alap igazolt. A puszta fájllétrehozás nem elfogadási bizonyíték.
