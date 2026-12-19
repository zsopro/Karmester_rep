# Karmester

AI-modellfüggetlen, többprojektet kezelő fejlesztésirányító és fejlesztés-végrehajtó platform.

## Projektállapot
- **Dokumentáció:** 0.3.0
- **Fejlesztés:** elindítva, aktuális szakasz M00
- **Repository:** `zsopro/Karmester_rep`
- **Aktív fejlesztési ág:** `sajat_1`
- **Main:** felhasználói kifejezett engedély nélkül nem módosítható.

## Dokumentációs térkép
- [00 – Project Master Specification](00_PROJECT_MASTER_SPECIFICATION.md) – termékcél, követelmények és minőségi elvek.
- [01 – Target Architecture](01_TARGET_ARCHITECTURE.md) – tíz logikai réteg.
- [02 – Workflows and Data Flows](02_WORKFLOWS_AND_DATA_FLOWS.md) – fő folyamatok.
- [03 – Data Model and Traceability](03_DATA_MODEL_AND_TRACEABILITY.md) – entitások és nyomon követés.
- [04 – Agent, Skill and Orchestration](04_AGENT_SKILL_AND_ORCHESTRATION.md) – agentmodell és párhuzamosítás.
- [05 – Verification and Recovery](05_VERIFICATION_AND_RECOVERY.md) – SelfTest, javítás és rollback.
- [06 – Security and Tenant Isolation](06_SECURITY_AND_TENANT_ISOLATION.md) – biztonsági alapok.
- [07 – Dashboard and Operations](07_DASHBOARD_AND_OPERATIONS.md) – felület és üzemeltetés.
- [08 – Technology Decisions](08_TECHNOLOGY_DECISIONS.md) – ADR-folyamat.
- [09 – Risks and Open Decisions](09_RISKS_AND_OPEN_DECISIONS.md) – kockázatok és döntési kapuk.
- [10 – Implementation Roadmap](10_IMPLEMENTATION_ROADMAP.md) – teljes fejlesztési szakaszok.
- [12 – Architecture Audit](12_ARCHITECTURE_AUDIT_AND_LAYER_FINALIZATION.md) – rétegmodell-audit.
- [Project Execution State](PROJECT_EXECUTION_STATE.md) – tényleges fejlesztési állapot.

## Fejlesztési alapelvek
- A teljes Karmester képességkészletére fejlesztünk; a szakaszok a megvalósítás sorrendjét határozzák meg.
- Minden fejlesztés a `sajat_1` ágon történik.
- A `main` ág érintetlen marad, amíg a tulajdonos másként nem rendelkezik.
- Minimális szükséges kód, maximális érthetőség és ellenőrizhetőség.
- A kód célját, invariánsait, szerződéseit, mellékhatásait és bővítési pontjait pontosan kommentelni kell.
- Minden automatikus javítás után kötelező az újratesztelés, értékelés és naplózás.

## Első fejlesztési szakasz
Lásd: [M00 – Fejlesztési alap és platformkeret](10_IMPLEMENTATION_ROADMAP.md) és [aktuális végrehajtási állapot](PROJECT_EXECUTION_STATE.md).