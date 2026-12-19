# Karmester – kockázatok és nyitott döntések

## Fő kockázatok

| ID | Kockázat | Kezelés |
|---|---|---|
| R-001 | Túl nagy rendszer egyidejű fejlesztése | Függőségi DAG, szakaszos integráció, folyamatos teszt |
| R-002 | AI hibás vagy kitalált állapotot állít | Bizonyíték-alapú állapotgép, schema validation |
| R-003 | Agentek fájlütközése | Lease, patch queue, konfliktusellenőrzés |
| R-004 | Tenant adatszivárgás | Többrétegű izolációs teszt és audit |
| R-005 | Credential kiszivárgás | Vault/Broker, maszkolás, minimális jogosultság |
| R-006 | Prompt injection repository/skill tartalomból | Tartalom és utasítás szétválasztása, sandbox, policy |
| R-007 | Automatikus javítás új hibát okoz | Kötelező post-fix recheck és rollback |
| R-008 | Túlzott token- és infrastruktúraköltség | Budget, kvóta, metering, riasztás |
| R-009 | Túl korai mikroszolgáltatás-bontás | Moduláris monolit és mérés |
| R-010 | Dokumentáció és kód eltér | Traceability, CI ellenőrzés, rendszeres audit |
| R-011 | GitHub rossz ág módosítása | Célág allowlist, írás előtti ref-ellenőrzés |
| R-012 | Event stream adatvesztés/duplikáció | Outbox/inbox, idempotencia, snapshot recovery |

## Döntési kapuk

- **G0 – Termékhatár:** teljes célképesség elfogadott; az egyes képességek megvalósítási sorrendje és jóváhagyási policy-je részletezendő.
- **G1 – Adatmodell és szerződések:** entitások, API-k, event schema és migráció.
- **G2 – Workflow:** állapotgépek, retry, checkpoint, idempotencia és emberi kapuk.
- **G3 – Biztonság:** threat model, tenant boundary, sandbox, secrets és jogosultság.
- **G4 – Technológia:** stack és ADR-ek, prototípusok.
- **G5 – Operáció:** backup, monitoring, RPO/RTO, költség és incidens.
- **G6 – Megvalósítási kapu:** az érintett szakasz specifikációja, tesztterve és jóváhagyása.

A G0 nem egy szűk MVP kiválasztását jelenti: a teljes termékcél a Master Specificationben szerepel. A kapuk a végrehajtás kockázatát és sorrendjét tisztázzák.

## Nyitott döntések
- végleges alkalmazásstack;
- adatbázis és event/queue megoldás;
- agent futtatás: szerveroldali sandbox és későbbi helyi runtime határai;
- GitHub írási műveletek jóváhagyási mátrixa;
- retention/export/törlés;
- RPO/RTO és rendelkezésre állás;
- billing és fizetési integráció;
- provider/model policy és költségkorlát.

Egy nyitott döntés csak az általa érintett feladatot blokkolhatja; független munka folytatható.