# Karmester – Project Execution State

**Dokumentációs verzió:** 0.4.0
**Projektállapot:** `M00_IN_PROGRESS`
**Repository:** `zsopro/Karmester_rep`
**Aktív ág:** `sajat_1`
**Main ág:** felhasználói engedély nélkül nem módosítható

## Aktuális végrehajtási tartomány
A felhasználó jóváhagyta az M00-tól M06 teljes befejezéséig tartó fejlesztést. A részletes task- és elfogadási terv: [M00_M06_EXECUTION_PLAN.md](M00_M06_EXECUTION_PLAN.md).

## Állapotösszegzés
- [x] Termékcél és teljes képességirány rögzítve.
- [x] 10 rétegű logikai célarchitektúra baseline rögzítve.
- [x] ADR-0001 alap technológiai irány felhasználói jóváhagyást kapott.
- [x] Első pnpm workspace-, API-, frontend- és shared-contract váz létrehozva.
- [x] API konstrukció és hálózati indítás szétválasztva.
- [x] API liveness unit teszt és shared contract tesztek létrehozva.
- [x] CI typecheck + unit/contract teszt + build ellenőrzésre bővítve.
- [x] Az új CI-pipeline sikeres.
- [ ] Lockfile-alapú reprodukálható telepítés.
- [ ] Lint, konfigurációs validáció, audit/trace/redaction és adatbázis-prototípus.
- [ ] M00 teljes elfogadása.
- [ ] M01–M06 megvalósítása és szakaszonkénti elfogadása.

## M00 – Fejlesztési alap és platformkeret

### Elkészült és igazolt
- pnpm workspace, React/Vite web, Fastify API és közös Zod contracts.
- `createServer()` tiszta konstrukciója; importkor nem indul hálózati listener.
- API liveness teszt: HTTP státusz és válaszszerződés.
- Shared health contract pozitív és negatív validációs teszt.
- GitHub Actions: dependency install, typecheck, unit/contract tests, build.

### CI bizonyíték
- Workflow: `.github/workflows/ci.yml`
- Sikeres run: [50478054515](https://github.com/zsopro/Karmester_rep/actions/runs/50478054515)
- Vizsgált commit: `6a9d05019e56a4833f2d0a401330b128907a36eb`
- Eredmény: install, typecheck, unit/contract tests és build mind sikeres.
- A későbbi dokumentációs commitok nem módosították a futtatott kódot.
- A CI továbbra is `pnpm install --no-frozen-lockfile` parancsot használ; committed lockfile még nincs, ezért a reprodukálható telepítés nyitott.

### Nyitott M00 feladatok
- [ ] Lockfile és frozen install.
- [ ] Lint és formázás.
- [ ] Központi, Zod-alapú konfigurációs séma és negatív tesztek.
- [ ] Strukturált log, request/correlation ID, redaction és egységes hibaszerződés.
- [ ] PostgreSQL, migráció és tranzakciós tenant-scope prototípus.
- [ ] Queue/worker retry és idempotencia prototípus.
- [ ] L0–L9 függőségi szabályok és automatizált ellenőrzés.
- [ ] Tiszta checkout és M00 lezáró ellenőrzés.

## M01–M06
A következő szakaszok még nem tekinthetők implementáltnak. A végrehajtás az M00_M06_EXECUTION_PLAN.md tasklistje és kapui szerint halad. Minden szakasz csak bizonyíték-alapú lezárással léphet tovább.

## Biztonsági és branch szabály
Minden repository-írás explicit `branch: "sajat_1"` paraméterrel történik. A `main` ágra felhasználói engedély nélkül semmilyen commit, fájlmódosítás, merge vagy ref-módosítás nem végezhető.
