# Karmester – Project Execution State

**Dokumentációs verzió:** 0.3.1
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
- [x] M00 első alkalmazás- és monorepo-vázának létrehozása megkezdődött.
- [ ] M00 technikai prototípusok és nyitott technológiai részletek lezárása.
- [ ] M00 projektstruktúra, CI, lint, teszt és build teljes ellenőrzése.
- [ ] M00 fejlesztési alap elfogadása.

## Aktuális munkaszakasz: M00 – Fejlesztési alap és platformkeret
Cél: olyan ellenőrizhető fejlesztési környezet kialakítása, amelyben a későbbi rétegek és agentek biztonságosan, egységes szabályok szerint dolgozhatnak.

### Döntés
- TypeScript + pnpm workspaces monorepo.
- React + Vite frontend.
- Node.js + Fastify API.
- PostgreSQL adatbázis.
- Vitest tesztkeret; Playwright E2E a megfelelő szakaszban.
- GitHub Actions CI.
- Drizzle/Prisma és Zod/TypeBox választás prototípus alapján.
- Redis/BullMQ bevezetése külön worker/queue prototípus után.

### M00 feladatok
- [ ] TASK-M00-001 – Repository- és branch policy automatizálási szabályai.
- [x] TASK-M00-002A – Alap technológiai irány jóváhagyása (ADR-0001).
- [ ] TASK-M00-002B – Nyitott technológiai részletek prototípusos lezárása.
- [ ] TASK-M00-003 – Moduláris projektstruktúra és függőségi szabályok.
- [ ] TASK-M00-004 – Konfigurációs és környezetkezelési alap.
- [ ] TASK-M00-005 – Lint, typecheck, unit teszt és build pipeline.
- [ ] TASK-M00-006 – Audit, log, trace és hibakezelési konvenció.
- [ ] TASK-M00-007 – Fejlesztői útmutató és kódkommentelési szabály.
- [ ] TASK-M00-008 – M00 ellenőrző tesztcsomag és elfogadás.

## Bizonyíték és státusz
A GitHub fájlmódosítás és commit csak a forráskód repositoryba rögzítését bizonyítja. Build, lint, typecheck vagy teszt sikeressége kizárólag tényleges futtatás után állítható. A GitHub Actions első futásának eredményét külön kell ellenőrizni.

Minden teszteredmény konkrét commithez és konfigurációhoz kötendő. Minden automatikus javítás után újraellenőrzés szükséges.

## Branch biztonság
Minden fejlesztési írási művelet explicit `sajat_1` célágat használ. A `main` ágra felhasználói engedély nélkül semmilyen írási művelet nem végezhető.
