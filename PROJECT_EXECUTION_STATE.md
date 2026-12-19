# Karmester – Project Execution State

**Dokumentációs verzió:** 0.5.0
**Projektállapot:** `M00_M03_IMPLEMENTATION_IN_PROGRESS`
**Repository:** `zsopro/Karmester_rep`
**Aktív ág:** `sajat_1`
**Tiltott írási ág:** `main` (felhasználói kifejezett engedélye nélkül)

## Végrehajtási tartomány
A felhasználó jóváhagyta az M00–M06 teljes befejezését. A részletes tasklista és elfogadási kapuk a [M00_M06_EXECUTION_PLAN.md](M00_M06_EXECUTION_PLAN.md) fájlban találhatók.

## Állapot röviden
- [x] ADR-0001 alapstack jóváhagyva.
- [x] pnpm monorepo, React/Vite, Fastify API és shared contracts.
- [x] pnpm lockfile generálva és workspace importer frissítve.
- [x] PostgreSQL, Drizzle és SQL migrációs alap.
- [x] Nem-superuser CI adatbázis-szereppel futó RLS tesztek.
- [x] M01 identity/session/RBAC alap implementálva.
- [x] M02 projektmemória/specifikáció első domain- és API-szelete implementálva.
- [x] M03 determinisztikus DAG-validátor és task state machine könyvtár létrehozva.
- [ ] M00 teljes elfogadása (lint, központi config, observability, queue prototípus és tiszta checkout).
- [ ] M01 biztonsági kiegészítések és teljes elfogadás.
- [ ] M02 AI/determinisztikus extraction, konfliktuskezelés, export és teljes elfogadás.
- [ ] M03 workflow adatmodell, orchestrator, gates, retry/idempotency és tesztelés.
- [ ] M04 repository/code intelligence.
- [ ] M05 provider/skill/context intelligence.
- [ ] M06 agent runtime/tool execution/sandbox/credential broker.

## CI-bizonyítékok
- [x] M00/M01/M02 első teljes CI-futás: [run 50479756088](https://github.com/zsopro/Karmester_rep/actions/runs/50479756088), commit `87b0abe48439f0a3a13e5d29c70cec9f333ae96d`. Install, migráció, RLS role provision, typecheck, unit/integration tesztek és build sikeres.
- [x] Lockfile refresh workflow: [run 50479873287](https://github.com/zsopro/Karmester_rep/actions/runs/50479873287). A planning workspace importer is bekerült a lockfile-ba.
- [ ] A planning package és a legutóbbi lockfile-frissítés utáni CI-futás még igazolandó.
- A legutóbbi korábbi CI-hiba oka az auth integration teszt hibás sorrendje volt: a teszt már kijelentkeztette az owner sessiont, mielőtt a tageltávolítást kérte volna. A teszt sorrendjét javítottuk; a javítás utáni sikeres futás bizonyítéka a fenti 50479756088.

## M00 – Fejlesztési alap
Elkészült: workspace, API/web/contracts váz, side-effect-free API konstrukció, liveness/contract tesztek, PostgreSQL migration runtime, transaction-local tenant scope, RLS policy-k, lockfile és frozen-lockfile telepítési irány.

Nyitott: lint/format, központi sémaellenőrzött config, strukturált log/request ID/redaction, queue/worker prototípus, L0–L9 importszabályok, teljes tiszta-checkout teszt.

## M01 – Identity, tenant és policy
Elkészült: User/Tenant/Membership/Session/Audit adatmodell, scrypt password hash, hash-elt opaque session token, HttpOnly cookie, CSRF, login/register/logout, membership list/invite/role change/removal, szerveroldali RBAC és PostgreSQL RLS.

Nyitott: e-mail verification, password reset, MFA, nem regisztrált user meghívása, owner transfer/last-owner protection, distributed rate limit, Credential Broker/Vault és production hardening.

## M02 – Projektmemória és specifikáció
Elkészült: Project, Source, Conversation, SessionState, KnowledgeItem, SpecificationVersion és ExecutionState modellek; tenant-scoped project/source/knowledge/conversation/focus API; javaslat- és user approval flow; checksumozott, verziózott specifikáció, egyetlen aktív approved verzió.

Nyitott: AI/determinisztikus tudáskinyerés, forráshely-precizitás, konfliktuskezelés, export/snapshot és Orchestrator-vezérelt execution state frissítés.

## M03 – Tervezés és workflow
Elkészült kód: tiszta DAG-validátor (ismeretlen/duplikált/self edge és ciklus detektálás), ready-node számítás, task state machine, retry backoff. Unit tesztek elkészültek, CI-igazolás még hátravan.

Következő: workflow/stage/task/dependency/gate adatmodell, idempotens workflow létrehozás, scheduler, task claim/lease, pause/resume/cancel, retry és checkpoint.

## M04–M06
Még nem tekinthetők implementáltnak. A fejlesztés az M00_M06_EXECUTION_PLAN.md taskjai és elfogadási kapui szerint folytatódik.

## Branch biztonság
Minden repository-írás explicit `branch: "sajat_1"` paraméterrel történik. A `main` ágra felhasználói engedély nélkül sem commit, sem fájlmódosítás, sem merge/ref-módosítás nem végezhető.
