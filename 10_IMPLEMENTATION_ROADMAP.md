# Karmester – teljes megvalósítási útiterv

**Verzió:** 0.3.0  
**Állapot:** fejlesztési baseline; a teljes termékcélra készült  
**Fejlesztési ág:** `sajat_1`

A roadmap a tíz architektúraréteg képességeit függőségi sorrendbe rendezi. Nem MVP-korlátozás: a teljes célrendszer minden képessége szerepel, de nem minden komponens fejleszthető egyszerre.

## M00 – Fejlesztési alap és platformkeret
- Repository/branch stratégia és védelmi szabályok.
- Projektstruktúra, moduláris monolit váz és rétegfüggőségi szabályok.
- Technológiai ADR-ek és kritikus prototípusok.
- Konfigurációkezelés, migrációs keret.
- CI, lint, teszt, build, audit, trace és hibakezelés.
- Fejlesztői dokumentáció és kódminőségi szabályok.

## M01 – Identity, tenant és policy
- Felhasználó, tenant, membership és session.
- RBAC/ABAC, objektumszintű jogosultság.
- Tenant izolációs tesztek.
- Vault/Credential Broker alap.
- Audit és rate limit.

## M02 – Projektmemória és specifikáció
- Project, source, conversation, session state.
- Idea, decision, requirement, risk.
- Master Specification és Execution State.
- Verziózás, forráshivatkozás, export.
- Beszélgetésfeldolgozás, fókusz és bizonytalanságkezelés.

## M03 – Tervezés és workflow
- Stage/task/dependency DAG.
- Elfogadási kritériumok és állapotgépek.
- Jóváhagyás, checkpoint, retry, idempotencia és recovery.
- Költség- és erőforrásbecslés.
- Plan Modification Engine.

## M04 – Repository és Code Intelligence
- GitHub App és engedélyezett repository scope.
- Repo/branch/commit/fájl lekérdezés és policy-alapú írás.
- Stable file identity, AST/symbol/dependency index.
- Shared module és capability profile.
- Code Provenance alapok.

## M05 – AI provider, skill és kontextus
- Provider abstraction és model routing.
- Skill registry, verziózás, ellenőrzés.
- Kontextusmanifest és tokenmérés.
- AI output schema validation.
- AI-javaslat és hiteles állapot elválasztása.

## M06 – Agent runtime és tool execution
- Agent profilok és lifecycle.
- Tool permission, sandbox, hálózati policy.
- Agent result contract.
- Token/idő/költség limitek.
- Helyi runtime adapter előkészítése.

## M07 – Multi-agent orchestration és change coordination
- DAG-alapú adaptív párhuzamosítás.
- Fájl lease, patch queue és konfliktusvizsgálat.
- Integrációs workflow.
- Agent pause/resume/cancel.
- Provenance és ellenőrzött újrafelhasználás.

## M08 – SelfTest, evidence és recovery
- Nyelvspecifikus syntax/lint/type/test adapterek.
- Test Coverage Matrix.
- Kötelező post-fix recheck.
- Evidence érvényesség, rollback és recovery.
- Security, performance és regression gate.

## M09 – Dashboard és operáció
- Projekt-, szakasz- és DAG-nézet.
- Agent live view valós eseményekből.
- Beavatkozások és audit.
- Token/költség/erőforrás dashboard.
- Értesítések, lokalizáció és akadálymentesség.

## M10 – Teljes SaaS és billing
- Többfelhasználós tenant admin és team.
- Előfizetési csomagok, kvóták és usage.
- Fizetés, számlázás és csomagváltás.
- Adatmegőrzés, export, account törlés.
- Ügyfélszolgálati és incidenskezelési folyamat.

## M11 – Advanced intelligence és folyamatos optimalizálás
- Continuous project audit.
- Skill performance evaluation.
- Requirement gap detection.
- Advanced recovery és költségoptimalizálás.
- Több provider, helyi/GPU/cloud runtime.
- Fejlett projekt- és kódgráf, keresés és ajánlórendszer.

## Szakaszindítási szabály
Minden szakaszhoz követelménylista, task DAG, elfogadási kritérium, tesztterv, kockázat, becslés és dokumentáció tartozik. A felhasználó egyetlen globális jóváhagyással indíthat folytonos, függőségileg érvényes szakasztartományt. A kritikus kötelező tesztkapu blokkol; az információs és ajánlott tesztkapu nem állítja meg automatikusan a fejlesztést.

A párhuzamos végrehajtás csak tiszta interfészek és független feladatok esetén történik. Az integráció és az ellenőrzés központilag koordinált.