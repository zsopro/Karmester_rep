# Karmester – Project Execution State

**Dokumentációs verzió:** 0.3.0  
**Projektállapot:** `DEVELOPMENT_INITIATED`  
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
- [x] Alap dokumentáció létrehozása megkezdve.
- [ ] M00 technológiai ADR-ek és prototípusok.
- [ ] M00 projektstruktúra, CI, lint, teszt és build.
- [ ] M00 fejlesztési alap elfogadása.

## Aktuális munkaszakasz: M00 – Fejlesztési alap és platformkeret
Cél: olyan ellenőrizhető fejlesztési környezet kialakítása, amelyben a későbbi rétegek és agentek biztonságosan, egységes szabályok szerint dolgozhatnak.

### M00 feladatok
- [ ] TASK-M00-001 – Repository- és branch policy automatizálási szabályai.
- [ ] TASK-M00-002 – Technológiai döntési mátrix és ADR-0001.
- [ ] TASK-M00-003 – Moduláris projektstruktúra és függőségi szabályok.
- [ ] TASK-M00-004 – Konfigurációs és környezetkezelési alap.
- [ ] TASK-M00-005 – Lint, typecheck, unit teszt és build pipeline.
- [ ] TASK-M00-006 – Audit, log, trace és hibakezelési konvenció.
- [ ] TASK-M00-007 – Fejlesztői útmutató és kódkommentelési szabály.
- [ ] TASK-M00-008 – M00 ellenőrző tesztcsomag és elfogadás.

## Bizonyíték
A dokumentumok GitHubra rögzítése önmagában dokumentációs teljesítés. Nem bizonyítja a kód, build, CI vagy automatizált teszt működését. Technikai státusz csak ténylegesen végrehajtott ellenőrzés után adható.

## Státuszszabály
A követelmény csak ellenőrizhető bizonyítékkal kaphat `TECHNICALLY_VERIFIED` vagy `ACCEPTED` státuszt. Minden javítás utáni recheck eredményét naplózni kell.