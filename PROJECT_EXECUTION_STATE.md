# Karmester – Project Execution State

**Dokumentációs verzió:** 0.6.0  
**Projektállapot:** `M00_M06_AUDIT_CONFIRMED_INCOMPLETE`  
**Repository:** `zsopro/Karmester_rep`  
**Aktív ág:** `sajat_1`  
**Tiltott írási ág:** `main` (felhasználói kifejezett engedélye nélkül)

## Végrehajtási tartomány
A felhasználó jóváhagyta az M06 teljes lezárását, majd a biztonsági, interakciós, automatizált tesztelési és dokumentációs munkát, az M07–M08 szakaszokat, végül a demóból továbbfejlesztett éles webalkalmazást.

## Auditált kiinduló commit
- `f07954a75791fd35c88b3d8adf4c40e9aa0903a9`
- CI: [50626231425](https://github.com/zsopro/Karmester_rep/actions/runs/50626231425) – sikeres.
- GitHub Pages deploy: [50626231344](https://github.com/zsopro/Karmester_rep/actions/runs/50626231344) – sikeres.
- Ezek a futások nem bizonyítják az M06–M08 teljes elfogadását.

## Állapot röviden
- [x] ADR-0001 alapstack jóváhagyva.
- [x] pnpm monorepo, React/Vite, Fastify API és shared contracts.
- [x] PostgreSQL, Drizzle és SQL migrációs alap.
- [x] M01 identity/session/RBAC első implementáció.
- [x] M02 projektmemória/specifikáció első implementáció.
- [x] M03 DAG-validátor és task state machine alap.
- [x] M06-hoz tartozó AgentRuntime, ToolRegistry és SandboxRunner absztrakció.
- [x] Credential Broker AES-256-GCM alap és credential API route-ok.
- [x] M06–M08 technikai audit és lezárási terv.
- [ ] M00–M05 minden blokkoló előfeltételének lezárása és elfogadása.
- [ ] M06 teljes lifecycle, worker, runtime wiring, izolált sandbox, budget enforcement, audit/provenance és E2E.
- [ ] M06 security acceptance.
- [ ] M07 multi-agent orchestration és change coordination.
- [ ] M08 SelfTest, evidence, acceptance gates és recovery.
- [ ] API–frontend valódi integráció és éles webalkalmazás.
- [ ] Production infrastruktúra és release acceptance.

## Kritikus M06 megállapítások
1. Az API agent útvonalai jelenleg profil CRUD-ot és futáslistázást biztosítanak; teljes run create/start/cancel lifecycle nincs.
2. Az API szerver nem kap AgentRuntime/ProviderRegistry/ToolRegistry/SandboxRunner végrehajtási függőséget.
3. A production entrypoint nem inicializál CredentialBroker-t.
4. A SandboxRunner csak izolált transport interfészt tartalmaz; konkrét, bizonyított container/microVM adapter nincs.
5. Nincs teljes worker lease/heartbeat/orphan recovery.
6. A ToolRegistry audit sink nincs DB adapterrel igazoltan bekötve.
7. Nincs teljes workflow→agent→provider→tool→sandbox→result→audit E2E.
8. Token/idő/költség keret futás közbeni enforcement és tartós elszámolása hiányos.
9. A sandbox/SSRF/path traversal/tool escalation/cross-tenant negatív tesztek hiányosak.

Részletes bizonyítékok: [M06–M08 technikai audit](M06_M08_TECHNICAL_AUDIT.md).

## M07–M08
A részletes végrehajtási terv: [M07_M08_EXECUTION_PLAN.md](M07_M08_EXECUTION_PLAN.md). Ezek csak az M06 és a blokkoló előfeltételek lezárása után fogadhatók el.

## Éles webalkalmazás
A GitHub Pages jelenleg statikus demót szolgál ki. Nem production backend. Élesítéshez API hosting, PostgreSQL, Redis/worker, izolált sandbox, credential keyring, HTTPS, CORS, production cookie/CSRF, monitoring, backup és rollback szükséges. A frontend csak a valóban bekötött API-funkciókat jelenítheti működőként.

## Állapotjelölési szabály
- `IMPLEMENTED`: kód jelen van.
- `TECHNICALLY_VERIFIED`: releváns tesztek és CI bizonyítják.
- `USER_VALIDATION_REQUIRED`: technikailag ellenőrzött, de felhasználói elfogadás szükséges.
- `ACCEPTED`: felhasználó elfogadta.

AI-javaslat önmagában nem állíthat hiteles státuszt. Egy szakasz nem zárható le dokumentáció vagy frontend build sikeréből.
