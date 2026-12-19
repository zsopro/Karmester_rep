# Karmester – Project Execution State

**Dokumentációs verzió:** 0.3.2
**Projektállapot:** `M00_IMPLEMENTATION_STARTED`
**Repository:** `zsopro/Karmester_rep`
**Aktív ág:** `sajat_1`
**Main ág:** felhasználói engedély nélkül nem módosítható

## Állapotösszegzés
- [x] Termékcél és teljes képességirány rögzítve.
- [x] 10 rétegű logikai célarchitektúra baseline rögzítve.
- [x] Specifikáció és végrehajtási állapot elkülönítve.
- [x] Agent/skill/provider/tool felelősségek rögzítve.
- [x] Adaptív párhuzamosítás és patch-alapú fájlkoordináció rögzítve.
- [x] Determinisztikus SelfTest és kötelező javítás utáni recheck rögzítve.
- [x] Pontos, naprakész kommentelés minőségi követelményként rögzítve.
- [x] Tenantizoláció, sandbox és Credential Broker követelmény rögzítve.
- [x] Repository és branch szabály rögzítve.
- [x] ADR-0001 alap technológiai irány felhasználói jóváhagyást kapott.
- [x] Első pnpm workspace-, API-, frontend- és shared-contract váz létrehozva.
- [x] Kezdeti GitHub Actions workflow létrehozva.
- [ ] Lockfile-alapú reprodukálható telepítés, lint és tesztpipeline.
- [ ] M00 technikai prototípusok és nyitott technológiai részletek lezárása.
- [ ] M00 teljes ellenőrzése és elfogadása.

## Aktuális munkaszakasz: M00 – Fejlesztési alap és platformkeret
Cél: olyan ellenőrizhető fejlesztési környezet kialakítása, amelyben a későbbi rétegek és agentek biztonságosan, egységes szabályok szerint dolgozhatnak.

### Elfogadott döntés
- TypeScript + pnpm workspaces monorepo.
- React + Vite frontend.
- Node.js + Fastify API.
- PostgreSQL adatbázis.
- Zod az első közös szerződéscsomagban; a validációs stratégia összehasonlító prototípusa még nyitott.
- Vitest tesztkeret; Playwright E2E a megfelelő szakaszban.
- GitHub Actions CI.
- Drizzle/Prisma és Redis/BullMQ választás prototípus alapján.

### Első kódolási szelet
- `apps/web`: React/Vite kezdőfelület és reszponzív alapstílus.
- `apps/api`: Fastify szerver és `/health/live` liveness végpont.
- `packages/contracts`: első közös Zod-séma.
- Gyökérszintű pnpm workspace, TypeScript-alapkonfiguráció és fejlesztői parancsok.
- GitHub Actions: kezdeti typecheck és build pipeline.

### M00 feladatok
- [ ] TASK-M00-001 – Repository- és branch policy automatizálási szabályai.
- [x] TASK-M00-002A – Alap technológiai irány jóváhagyása (ADR-0001).
- [ ] TASK-M00-002B – Nyitott technológiai részletek prototípusos lezárása.
- [ ] TASK-M00-003 – Moduláris projektstruktúra és függőségi szabályok; az első workspace-váz elkészült.
- [ ] TASK-M00-004 – Konfigurációs és környezetkezelési alap; kezdeti .env példa elkészült.
- [ ] TASK-M00-005 – Lint, typecheck, unit teszt és build pipeline; az első typecheck/build workflow létrejött, sikeres futás még nincs igazolva.
- [ ] TASK-M00-006 – Audit, log, trace és hibakezelési konvenció.
- [ ] TASK-M00-007 – Fejlesztői dokumentáció; az első indítási útmutató elkészült.
- [ ] TASK-M00-008 – M00 ellenőrző tesztcsomag és elfogadás.

## CI-bizonyíték
- Workflow: `.github/workflows/ci.yml`
- Első futás: [GitHub Actions run #1](https://github.com/zsopro/Karmester_rep/actions/runs/50477447269)
- Vizsgált commit: `7a0423bbb9d40cea78f268be34302ab46fd1b6bc`
- Utolsó lekérdezéskor státusz: `queued`, eredmény még nem áll rendelkezésre.
- A CI egyelőre nem tekinthető sikeresnek.

## Bizonyíték és státusz
A GitHub fájlmódosítás és commit csak a forráskód repositoryba rögzítését bizonyítja. Build, lint, typecheck vagy teszt sikeressége kizárólag tényleges futtatás után állítható.

Minden teszteredmény konkrét commithez és konfigurációhoz kötendő. Minden automatikus javítás után újraellenőrzés szükséges.

## Branch biztonság
Minden fejlesztési írási művelet explicit `sajat_1` célágat használ. A `main` ágra felhasználói engedély nélkül semmilyen írási művelet nem végezhető.
