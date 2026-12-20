# M07–M08 végrehajtási terv

**Repository:** zsopro/Karmester_rep  
**Ág:** sajat_1  
**Állapot:** tervezett; M06 és az M00–M05 blokkoló előfeltételek lezárása után indítható.

## M07 – Multi-agent orchestration & change coordination

### M07.1 Orchestrator control plane
- központi workflow coordinator;
- task claim/lease és worker heartbeat;
- agent profile routing és párhuzamossági limitek;
- pause/resume/cancel és retry;
- idempotens event/outbox feldolgozás.

### M07.2 Agent assignment és collaboration
- állandó specialisták és task-agentek;
- capability/skill alapú kiválasztás;
- task input/output contract;
- központi, tenant-scoped eseménybusz;
- agentek közvetlen vezérlése helyett Orchestrator közvetít.

### M07.3 Change coordination
- fájl és kódegység szintű lease;
- lease expiry és stale owner fencing token;
- patch queue, patch validation és conflict detection;
- integrációs queue és determinisztikus alkalmazási sorrend;
- védett branch policy enforcement.

### M07.4 Provenance és konfliktuskezelés
- task/agent/skill/model/file/patch/commit kapcsolatok;
- ütköző módosítások blokkolása vagy felhasználói döntésre emelése;
- újratervezés és csak érintett feladatok invalidálása.

### M07.5 Tesztelés és elfogadás
- két agent párhuzamos futtatása külön fájlokon;
- azonos fájlra versengő írás;
- lejárt lease és fencing token;
- worker crash és retry;
- pause/resume/cancel;
- tenant-scope negatív tesztek;
- nagy DAG stresszteszt.

## M08 – Verification, evidence & recovery

### M08.1 Evidence model
- TestPlan, TestRun, TestResult, EvidenceArtifact;
- requirement/task/agent/file/commit/test traceability;
- immutable hash és provenance.

### M08.2 SelfTest Engine
- unit, integration, contract, security, E2E, build és migration adapter;
- determinisztikus tesztfuttatás;
- tesztkörnyezet és dependency manifest;
- idő-, költség- és output limit.

### M08.3 Acceptance gates
- kritikus, ajánlott és információs gate;
- automatikus státusz csak validált evidence alapján;
- kritikus hiba blokkolja a továbblépést;
- felhasználói elfogadás külön státusz.

### M08.4 Recovery
- workflow/agent checkpoint;
- crash és orphan run felismerés;
- idempotens retry;
- patch rollback és kompenzáló művelet;
- recovery utáni kötelező regressziós teszt.

### M08.5 Tesztelés és elfogadás
- hamis/hiányzó evidence elutasítása;
- hash mismatch és provenance tampering;
- kritikus gate blokkolás;
- retry és rollback;
- orphan worker recovery;
- teljes regression és E2E;
- reprodukálható CI evidence.

## Közös minőségi kapuk

- minden DB-objektum tenant RLS-sel védett;
- minden író API CSRF- és permission-védett;
- minden worker művelet lease/fencing tokennel védett;
- minden futás korlátozott idővel, tokennel, költséggel és outputtal;
- minden secret csak broker callbacken belül érhető el;
- AI-output nem írhat közvetlenül hiteles workflow/acceptance státuszt;
- CI: frozen install, migration, typecheck, unit, integration, security, build;
- E2E: desktop és mobil frontend, auth, projekt, workflow, agent run, approval, audit.

## Kiadási kapu

M07 és M08 csak akkor zárható le, ha minden kritikus elfogadási kritérium TECHNICALLY_VERIFIED, az evidence visszakereshető, a security regresszió zöld, és a felhasználói validáció külön megtörtént.
