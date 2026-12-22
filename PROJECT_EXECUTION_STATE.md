# Karmester – Project Execution State

**Dokumentációs verzió:** 0.7.0  
**Projektállapot:** `M06_FINALIZATION_IN_PROGRESS`  
**Repository:** `zsopro/Karmester_rep`  
**Aktív ág:** `sajat_1`  
**Tiltott írási ág:** `main` (felhasználói kifejezett engedélye nélkül)

## Aktuális végrehajtási állapot

A felhasználó jóváhagyta az M06 teljes lezárását, majd az M07–M08 végrehajtását. Az M06 jelenleg nem elfogadott: a jelenlegi kód több alapkomponenst tartalmaz, de nincs bizonyítva a teljes, DB-backed workflow → agent → provider/tool → sandbox → result/audit lánc.

## Friss módosítások

- `AgentLeaseWorker`: determinisztikus heartbeat/completion race-kezelés, worker polling loop, idle backoff és graceful stop.
- `PostgresAgentJobStore`: tenant-RLS tranzakciók, atomikus `SKIP LOCKED` claim, worker-ID/fencing-token alapú heartbeat és acknowledgement.
- Sikeres run/task tranzakciós lezárás; retryable hiba esetén új attempt létrehozása és késleltetett újrafuttatás.
- API: tenant-scoped agent run queue és cancel végpont CSRF/RBAC és audit mellett.
- Regressziós tesztek az adapterhez, lease-fencinghez, retryhoz és worker shutdownhoz.
- `M06_FINALIZATION_TRACKER.md`: a 2026-12-22-i implementáció és CI bizonyíték rögzítve.
- `M07_M08_EXECUTION_PLAN.md`: részletes, függőséghelyes M07/M08 végrehajtási terv, acceptance gate-ekkel.
- CI concurrency: `cancel-in-progress: false`.

## CI bizonyíték

- `04a0fd761c2e6786da707906736d1c7cc9185638`: CI [51015520674](https://github.com/zsopro/Karmester_rep/actions/runs/51015520674) – SUCCESS. Migrációk, RLS teszt role, typecheck, unit/contract tesztek és build zöld.
- Ez a CI a dokumentációs frissítés előtti kódállapotot igazolja; a mostani dokumentációs commit után új CI futás indul.
- A CI siker nem helyettesíti a hiányzó PostgreSQL concurrency/E2E/security acceptance teszteket.

## M06 állapot

- [x] AgentRuntime alap és provider adapter szerződés.
- [x] ToolRegistry alap: allowlist, permission scope, input validation, side-effect policy, timeout/cancel.
- [x] SandboxRunner validációs absztrakció: digest pin, shell tiltás, hálózat tiltás, path/file/output limitek.
- [x] Credential Broker AES-256-GCM és tenant-kötött AAD alap.
- [x] AgentLeaseWorker koordinátor alap és unit tesztek.
- [x] PostgreSQL-alapú atomikus claim/heartbeat/complete/fail adapter első implementációja; a valódi concurrency integrációs teszt még nyitott.
- [~] Worker polling loop és graceful stop; külön production worker process és orphan recovery még nyitott.
- [~] Agent run queue/cancel API; a teljes runtime végrehajtási lánc még nyitott.
- [ ] AgentRuntime/ProviderRegistry/ToolRegistry/SandboxRunner tényleges API/worker bekötése.
- [ ] DB-persistáló tool audit és teljes AgentResult/artifact/provenance.
- [ ] Credential Broker production keyring startup integráció.
- [ ] Futás közbeni token/idő/költség enforcement.
- [ ] Valódi, izolált container/microVM sandbox transport és negatív tesztek.
- [ ] Workflow → agent → provider → tool → sandbox → result → audit E2E.
- [ ] M06 security acceptance és reprodukálható CI evidence.

Részletes lista: [M06_FINALIZATION_TRACKER.md](M06_FINALIZATION_TRACKER.md).

## M00–M05 előfeltételek

Az M00–M05 végrehajtási tervben több nyitott feladat maradt. M06 végleges elfogadása előtt különösen az M00 config/observability/worker lifecycle, M03 workflow gate/idempotency/resource policy, M04 repository/branch policy és M05 működő provider/skill/output validation/budget előfeltételeit kell ellenőrizni és lezárni. A meglévő komponensek puszta jelenléte nem jelent szakasz-elfogadást.

## M07–M08

A terv részletesítve: [M07_M08_EXECUTION_PLAN.md](M07_M08_EXECUTION_PLAN.md).

- M07 felelőssége: Orchestrator, agent routing, párhuzamosítás, fájl-/kódegység lease, patch/integration queue és provenance.
- M08 felelőssége: evidence, SelfTest Engine, acceptance gate, checkpoint, recovery, rollback és regressziós újrateszt.
- M07/M08 implementáció csak az M06 és a kritikus előfeltételek TECHNICALLY_VERIFIED állapota után zárható el; tervezés és szerződés-előkészítés addig is végezhető.

## Éles webalkalmazás

A GitHub Pages továbbra is statikus demó. Production alkalmazásként nem használható, amíg nincs biztonságosan telepített API, PostgreSQL/RLS, Redis/worker, izolált sandbox, Credential Broker keyring, HTTPS/CORS, production session/CSRF, monitoring, backup és rollback. A frontend csak a ténylegesen bekötött API-funkciókat jelezheti működőnek.

## Állapotjelölési szabály

- `IMPLEMENTED`: kód jelen van.
- `TECHNICALLY_VERIFIED`: releváns tesztek és CI bizonyítják.
- `USER_VALIDATION_REQUIRED`: technikailag ellenőrzött, de felhasználói elfogadás szükséges.
- `ACCEPTED`: felhasználó elfogadta.

AI-javaslat önmagában nem állíthat hiteles státuszt. Szakasz nem zárható le dokumentáció vagy frontend build sikeréből.
