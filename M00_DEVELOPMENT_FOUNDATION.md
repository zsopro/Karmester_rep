# M00 – Fejlesztési alap és platformkeret

**Szakaszazonosító:** M00
**Állapot:** IN_PROGRESS
**Cél:** a Karmester későbbi fejlesztéséhez biztonságos, reprodukálható, mérhető és bővíthető fejlesztési alap.

## M00 határa
M00 nem valósítja meg a Karmester üzleti funkcióit. A fejlesztési környezetet, architektúra-kereteket, kódminőségi szabályokat, CI-t, konfigurációt és megfigyelhetőségi alapokat készíti elő.

## Elfogadott alapstack
Az ADR-0001 felhasználói jóváhagyást kapott: TypeScript, pnpm workspaces, React + Vite, Node.js + Fastify, PostgreSQL, Vitest és GitHub Actions. A Drizzle/Prisma, Zod/TypeBox és Redis/BullMQ részletek prototípus alapján véglegesítendők.

## Első megvalósítási szelet
- [x] pnpm workspaces gyökérkonfiguráció és közös TypeScript-alapkonfiguráció.
- [x] `apps/web` – React + Vite kezdőalkalmazás.
- [x] `apps/api` – Fastify API és liveness végpont.
- [x] `packages/contracts` – első közös Zod-séma.
- [x] Kezdeti GitHub Actions workflow létrehozása.
- [x] Első CI-futás: dependency install, typecheck és build sikeres.
- [ ] Lockfile és tiszta checkoutból reprodukálható telepítés.

## Feladatok

### TASK-M00-001 – Repository- és branch policy
- [x] Repository és aktív ág rögzítése.
- [x] Main ág tiltott műveleteinek dokumentálása.
- [ ] A branch policy automatizált ellenőrzési lehetőségének vizsgálata.
- Elfogadás: minden írási művelet explicit `sajat_1` ágra céloz; mainre nincs írás.

### TASK-M00-002 – Technológiai döntés és ADR
- [x] Alap technológiai irány felhasználói jóváhagyása (ADR-0001).
- [ ] Drizzle vagy Prisma összehasonlító prototípus.
- [ ] Zod vagy TypeBox összehasonlító prototípus.
- [ ] PostgreSQL tranzakció, migráció és tenant-scope prototípus.
- [ ] Worker/queue retry és idempotencia prototípus.
- Elfogadás: a nyitott döntésekhez reprodukálható bizonyíték és dokumentált döntés tartozik.

### TASK-M00-003 – Moduláris projektstruktúra
- [x] Monorepo gyökér és kezdeti workspace-csomagok.
- [ ] L0–L9 logikai modulok és függőségi irányok leképezése.
- [x] Első shared contracts package.
- [ ] Import/függőségi szabályok automatikus ellenőrzése.
- Elfogadás: import/függőségi szabályok automatikusan ellenőrizhetők.

### TASK-M00-004 – Konfiguráció és környezet
- [x] Alap API környezeti változók mintafájlja.
- [ ] Környezetenkénti konfiguráció és sémavalidáció.
- [ ] Secret reference, nem nyers secret.
- [ ] Lokális fejlesztői környezet teljes dokumentálása és tiszta checkout tesztje.
- Elfogadás: hiányos/hibás konfiguráció induláskor egyértelmű hibát ad; titok nem kerül logba.

### TASK-M00-005 – CI, lint, typecheck, test és build
- [x] Kezdeti GitHub Actions workflow létrehozása.
- [ ] Formázás és lint.
- [x] Statikus típusellenőrzés sikeres CI-futtatással igazolva.
- [ ] Unit teszt és integrációs teszt keret.
- [x] Build sikeres CI-futtatással igazolva.
- [ ] Lockfile-alapú reprodukálható telepítés.
- [ ] Branch-scope ellenőrzés.
- Elfogadás: tiszta checkoutból egy dokumentált paranccsal lefutó pipeline.

### TASK-M00-006 – Audit, log, trace és hibakezelés
- [ ] Strukturált logformátum.
- [ ] Correlation/trace ID.
- [ ] Audit esemény és normál log elkülönítése.
- [ ] PII/secret maszkolás.
- [ ] Hibatípusok és retry policy.
- Elfogadás: egy kérés végigkövethető, titkok nem jelennek meg.

### TASK-M00-007 – Fejlesztői dokumentáció
- [x] Fejlesztési szabályzat.
- [x] Branch policy.
- [x] Kezdeti telepítési és indítási parancsok.
- [ ] Modul- és kódkommentelési útmutató.
- Elfogadás: új fejlesztő a dokumentációból reprodukálhatóan el tudja indítani a projektet.

### TASK-M00-008 – M00 ellenőrzés és elfogadás
- [ ] Tiszta checkout teszt.
- [x] CI első sikeres futása rögzítve.
- [ ] Konfigurációs negatív teszt.
- [ ] Secret/log ellenőrzés.
- [ ] Függőségi szabály teszt.
- [ ] Felhasználói ellenőrzés, ha szükséges.
- Elfogadás: minden kritikus kritérium teljesül és a bizonyíték a végrehajtási állapotban rögzített.

## M00 kimenete
- elfogadott technológiai ADR;
- működő repo- és projektstruktúra;
- CI/lint/typecheck/test/build;
- konfigurációs és secret-kezelési alap;
- log/audit/trace alap;
- lokális fejlesztői útmutató;
- M00 tesztbizonyíték és lezárási jegyzőkönyv.

## Függőségek
M00 után M01–M11 szakaszok a roadmap szerint indulhatnak. Az üzleti kód csak a szükséges alapok és modulhatárok ellenőrzése után indul.
