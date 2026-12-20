# M06–M08 technikai audit és lezárási terv

**Auditált ág:** `sajat_1`
**Auditált commit:** `f07954a75791fd35c88b3d8adf4c40e9aa0903a9`
**Dátum:** 2026-12-20
**Státusz:** audit elkészült; a szakaszok nincsenek elfogadva.

## Vezetői összefoglaló

A repository tartalmaz M06-hoz kapcsolódó alapkönyvtárakat és adatbázis-táblákat, de a teljes végrehajtási lánc még nincs összekötve. Az M06 ezért nem tekinthető befejezettnek. A M00–M05 végrehajtási terv több kötelező eleme szintén nyitott; ezek közül az M03 workflow worker és az M04 repository gateway különösen fontos előfeltételek.

A legutóbbi `f07954a` commit CI futása sikeres, a Pages build és deploy is sikeres. Ez a frontend build és a jelenlegi tesztcsomag sikerét igazolja, nem az M06–M08 teljes elfogadását.

## Bizonyítottan meglévő komponensek

- `packages/agent-runtime`: AgentRuntime, ToolRegistry, SandboxRunner absztrakció, valamint az új AgentLeaseWorker koordinátor és unit tesztek.
- `packages/ai`: provider registry, modellválasztás, kontextus-építés, redaction és verziózott SkillRegistry alap.
- `packages/database`: agent_profiles, agent_runs, tool_executions, credentials, sandbox_runs és tenant RLS migráció.
- `apps/api`: agent profile CRUD részleges API, agent run lista, credential vault útvonalak.
- Credential Broker: AES-256-GCM, tenant/provider/id/version AAD, rotáció és visszavonás.
- ToolRegistry: tool allowlist, permission scope, side-effect policy, input validation, timeout, cancellation és hash-alapú audit interfész.
- SandboxRunner: digest-pinned image ellenőrzés, shell-entrypoint tiltás, hálózat tiltása, path és méretkorlátok; kizárólag izolált transport interfészen keresztül fut.

## Kritikus hiányosságok

### M00–M05 előfeltételek

- M00: központi config, observability, lint/format, tiszta checkout és teljes CI-elfogadás hiányos.
- M01: e-mail ellenőrzés, jelszó-visszaállítás, MFA, owner transfer/last-owner védelem, distributed rate limit, CORS allowlist és production DB role hardening nyitott.
- M02: konfliktuskezelés, export/snapshot és forráshely-precizitás nyitott.
- M03: teljes worker/scheduler, gate lifecycle, pause/resume/cancel, lease, retry/idempotency és tervmódosítás-hatásvizsgálat nincs elfogadva.
- M04: repository gateway, branch enforcement, fájl/diff/blob műveletek, file identity, code index és provenance nincs elfogadva.
- M05: valódi provider adapterek, routing, skill validation/trust boundary, strukturált output és költségelszámolás nincs elfogadva.

### M06 – Agent runtime

1. Az `agentRoutes` jelenleg profil létrehozást/módosítást és projektfutás-listázást biztosít; nincs teljes run create/start/cancel API.
2. Az API szerver nem kap AgentRuntime/ProviderRegistry/ToolRegistry/SandboxRunner végrehajtási függőséget.
3. A production `index.ts` nem inicializál CredentialBroker-t; a credential endpoint így konfiguráció nélkül 503-at adhat.
4. A SandboxRunner csak transport interfészre delegál. Nincs repositoryban igazolt, digest-pinned container/microVM worker implementáció.
5. A most hozzáadott `AgentLeaseWorker` biztosít egy lease/heartbeat/fencing-token alapú worker koordinátor absztrakciót és egységteszteket. A DB-backed atomikus claim/heartbeat/complete/fail adapter, tartós lease mezők, worker process és orphan recovery lifecycle még hiányzik.
6. A ToolRegistry audit sink csak interfész; nincs bizonyított DB-persistáló adapter bekötve.
7. Nincs végponttól végpontig tartó bizonyíték: workflow task → agent run → provider → tool → sandbox → result/artifact → audit.
8. Token/idő/költség keretek deklarálva vannak a profilban, de a futás közbeni enforcement és tartós elszámolás nincs igazolva.
9. A negatív sandbox escape, SSRF, path traversal, tool escalation és cross-tenant agent tesztcsomag hiányos.

**M06 elfogadási kapu:** minden fenti lifecycle és security elem implementálva, DB-vel integrálva, reprodukálható integrációs/E2E tesztekkel és CI-bizonyítékkal.

### M07 – Multi-agent orchestration és change coordination

Nincs még önálló M07 implementációs csomag. Szükséges:
- központi Orchestrator vezérelte task kiosztás;
- hibrid állandó specialisták és task-agentek;
- DAG-alapú biztonságos párhuzamosítás;
- agent heartbeat/lease és kapacitáskorlát;
- fájl-/kódegység lease, ütközésészlelés;
- patch queue, integrációs sor és determinisztikus merge policy;
- közös kontextus és agentek közötti provenance;
- konfliktuskezelés, retry, pause/resume/cancel;
- tenant- és project-scope izoláció;
- koordinációs stressz- és race-condition tesztek.

**M07 elfogadási kapu:** két vagy több agent csak nem ütköző, engedélyezett munkát végezhet párhuzamosan; azonos fájlra ütköző írás nem veszhet el; minden patch és döntés visszakövethető.

### M08 – Verification, evidence és recovery

Nincs még teljes M08 implementációs csomag. Szükséges:
- egységes TestPlan/TestRun/TestResult/Evidence modell;
- követelmény–task–agent–fájl–commit–teszt bizonyítéklánc;
- determinisztikus SelfTest Engine;
- CI és lokális tesztadapterek;
- kritikus/ajánlott/információs acceptance gate;
- hibakategorizálás és javítás utáni kötelező újrateszt;
- checkpoint, rollback és kompenzáló recovery;
- orphan worker/run helyreállítás;
- aláírt/ellenőrzött artifact hash és evidence provenance;
- teljes regression, security és E2E tesztcsomag.

**M08 elfogadási kapu:** az állapot csak géppel ellenőrzött evidence alapján léphet TECHNICALLY_VERIFIED állapotba; kritikus hiba blokkolja az elfogadást; recovery után a teljes érintett regressziós csomag újrafut.

## Végrehajtási sorrend

1. M00–M05 hiányzó blokkoló előfeltételeinek célzott lezárása.
2. M06 durable lifecycle, worker, runtime wiring, sandbox adapter, budgets, audit/provenance és E2E.
3. Security hardening és negatív tesztek.
4. M07 koordináció és change management.
5. M08 evidence, SelfTest, recovery és teljes regresszió.
6. API–frontend szerződések és valós interakciók.
7. dokumentáció, production deployment, monitoring, secrets és release acceptance.

## Éles webalkalmazás előfeltételei

A GitHub Pages demó statikus frontendként működik. Nem alkalmas éles tenantos alkalmazásként API-kulcsok vagy adatbázis-kapcsolatok kezelésére. Élesítéshez szükséges:
- HTTPS API host és CORS allowlist;
- production PostgreSQL + migráció + RLS app role;
- Credential Broker keyring secret management;
- Redis/worker/sandbox infrastruktúra;
- auth/session/CSRF cookie production konfiguráció;
- frontend API base URL és valódi auth/data loading;
- observability, rate limit, backup/restore és deployment rollback.

A Pages demó megmaradhat bemutatóként; az éles alkalmazást külön API-val és biztonságos hostinggal kell kiadni.

## Állapotjelölési szabály

- `IMPLEMENTED`: kód jelen van.
- `TECHNICALLY_VERIFIED`: releváns tesztek és CI bizonyítják.
- `USER_VALIDATION_REQUIRED`: technikailag ellenőrzött, de felhasználói elfogadás szükséges.
- `ACCEPTED`: felhasználó elfogadta.

Egyetlen modul sem jelölhető késznek pusztán dokumentáció vagy sikeres frontend build alapján.
