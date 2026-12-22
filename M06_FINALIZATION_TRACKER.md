# M06 véglegesítési nyomkövető

**Ág:** `sajat_1`  
**Állapot:** `IN_PROGRESS — NOT ACCEPTED`  
**Utolsó ellenőrzött kiinduló CI:** [51008239620](https://github.com/zsopro/Karmester_rep/actions/runs/51008239620) – sikeres, az `e9f97c8` commitra.  
**Aktuális kódmódosítások:** AgentLeaseWorker heartbeat/acknowledgement versenyhelyzet javítása és regressziós teszt; ezek CI-ellenőrzése külön fut.

Ez a dokumentum nem állítja késznek az M06-ot. Az M06 elfogadása csak az összes alábbi kritikus kapu teljesülésekor lehetséges.

## Bizonyított jelenlegi alapok

- AgentRuntime provider/model hívási és tool-loop alap.
- ToolRegistry allowlist, permission scope, side-effect policy, schema validation, timeout/cancel és hash audit interfész.
- SandboxRunner request-validáció, digest-pinned image allowlist, shell entrypoint tiltás, hálózat tiltás és fájl/output limitek.
- AgentProfile és AgentRun adatmodell.
- Credential Broker AES-256-GCM, tenant/provider/id/version AAD, rotáció/visszavonás és callbacken belüli secret hozzáférés.
- AgentLeaseWorker absztrakció fencing tokennel, heartbeat és unit tesztekkel.
- PostgreSQL migrációs alap és tenant RLS.

Ezek részkomponensek, nem a teljes végrehajtási lánc.

## Kötelező lezárási feladatok

| ID | Feladat | Elfogadási bizonyíték | Állapot |
|---|---|---|---|
| M06-01 | DB-backed atomic claim/heartbeat/complete/fail adapter | versenyhelyzetes PostgreSQL integrációs tesztek, fencing token ellenőrzés | OPEN |
| M06-02 | Worker process és graceful shutdown | worker indítás/leállítás, lease expiry és orphan recovery teszt | OPEN |
| M06-03 | API run create/start/cancel és permission | auth + CSRF + RBAC + tenant negatív API teszt | OPEN |
| M06-04 | AgentRuntime és ProviderRegistry tényleges bekötése | workflow task → agent run → provider E2E | OPEN |
| M06-05 | Tool audit DB adapter | minden tool kísérlethez tartós, titokmentes audit rekord | OPEN |
| M06-06 | Sandbox izolált transport implementáció | digest pin, non-root, read-only rootfs, no network, resource cap és escape negatív tesztek | OPEN |
| M06-07 | Credential Broker production keyring integráció | startup fail-closed, rotáció, secret redaction, tenant isolation teszt | OPEN |
| M06-08 | Token/idő/költség budget enforcement | limit előtti/utáni teszt, tartós usage accounting | OPEN |
| M06-09 | AgentResult/artifact/provenance | hash-elt artifact és task/agent/provider/model/commit kapcsolat | OPEN |
| M06-10 | Recovery | worker crash, lease expiry, retry cap, stale worker fencing | OPEN |
| M06-11 | Security negative suite | path traversal, tool escalation, SSRF, cross-tenant, secret leak, sandbox escape | OPEN |
| M06-12 | End-to-end acceptance | clean DB migration + API + worker + provider/tool/sandbox + audit E2E | OPEN |
| M06-13 | Dokumentáció és CI evidence | commit SHA-hoz kötött tesztfutás, konfiguráció, known limits, rollback | OPEN |

## Előfeltétel-függőségek

M06 nem fogadható el az alábbi alapok nélkül:
- M00: validált runtime config, strukturált/redaktált logolás, queue/worker lifecycle és tiszta CI.
- M03: workflow task lifecycle, gate és pause/resume/cancel, idempotency és budget policy.
- M04: explicit branch/repository scope és auditálható repository műveletek.
- M05: működő provider adapter, output schema validation, prompt injection boundary és usage accounting.

A nem blokkoló M00–M05 fejlesztéseket M06-tal párhuzamosan lehet végezni, de a kritikus előfeltétel hiánya nem fedhető el.

## M06 lezárási szabály

- Minden OPEN feladatnak IMPLEMENTED, majd TECHNICALLY_VERIFIED állapotba kell jutnia.
- A kritikus biztonsági teszt bukása blokkolja az elfogadást.
- Az AI által generált státusz nem bizonyíték.
- A felhasználói elfogadás külön státusz: TECHNICALLY_VERIFIED után USER_VALIDATION_REQUIRED, majd csak explicit felhasználói elfogadással ACCEPTED.
- A GitHub Pages demó buildje nem M06 bizonyíték.

## 2026-12-22 végrehajtási frissítés

**Ellenőrzött commit:** `04a0fd761c2e6786da707906736d1c7cc9185638`  
**CI:** [51015520674 – SUCCESS](https://github.com/zsopro/Karmester_rep/actions/runs/51015520674)

### Új implementációk

- `PostgresAgentJobStore`: tenanthez kötött tranzakciós RLS-kontextus; atomikus `FOR UPDATE SKIP LOCKED` claim; worker ID + UUID fencing token alapú heartbeat/complete/fail ellenőrzés.
- A claim a workflow task sort is zárolja, ellenőrzi a `ready/pending` állapotot és az `available_at` időt.
- A sikeres agent run ugyanabban a tranzakcióban completed állapotba teszi a workflow taskot és titok-redaktált, korlátozott eredményösszefoglalót tárol.
- Retryable hiba esetén a régi agent run lezárul, a task visszakerül `ready` állapotba, és új, növelt attempt számú queued agent run jön létre; a retry késleltetését a worker claim tiszteletben tartja.
- `AgentLeaseWorker.runLoop()`: poll, idle backoff és prompt graceful stop.
- API: tenant-scoped agent run queue és cancel végpont, CSRF/RBAC ellenőrzéssel és audit eseménnyel.
- Regressziós tesztek: determinisztikus heartbeat race, PostgreSQL adapter fencing/tenant claim, task completion/retry, idle shutdown.

### Aktuális státusz – mit bizonyít a CI?

A 51015520674 futásban sikeres volt:
- PostgreSQL migrációk alkalmazása;
- nem-superuser RLS teszt role provisionálása;
- teljes TypeScript typecheck;
- unit és contract tesztek;
- teljes workspace build.

**Fontos korlát:** a PostgreSQL store jelenlegi tesztjei determinisztikus SQL-adapter tesztek, nem több workerrel futó valódi PostgreSQL versenyhelyzetes integrációs tesztek. A teljes M06 ezért továbbra is `IN_PROGRESS — NOT ACCEPTED`.

### Nyitva maradt M06 blokkolók

- valódi PostgreSQL concurrency, lease expiry és stale-worker fencing integrációs tesztek;
- külön worker process és production startup/shutdown;
- lejárt lease-ek automatikus orphan recovery-je;
- AgentRuntime + ProviderRegistry tényleges bekötése; jelenleg nincs teljes, konfigurált provider végrehajtási lánc;
- ToolRegistry DB audit sink;
- SandboxRunner valódi, izolált container/microVM transport;
- Credential Broker production keyring startup integráció;
- token/idő/költségkeretek futás közbeni enforcementje;
- teljes AgentResult/artifact/provenance és workflow-to-agent E2E;
- negatív security tesztcsomag és M06 acceptance.

A fenti feladatok mind `OPEN` állapotban maradnak, amíg az elfogadási bizonyíték rendelkezésre nem áll.

## 2026-12-22 – végrehajtási kör 2

**Ellenőrzött commit:** `df4509dfcc378921f7eaad0ae6b3c0d4721a5b44`  
**CI:** [51016591518 – SUCCESS](https://github.com/zsopro/Karmester_rep/actions/runs/51016591518)

### További implementációk

- `DatabaseToolAuditSink`: a ToolRegistry audit rekordjait tenant scope alatt, kizárólag input/output hash-sel és korlátozott metaadatokkal tárolja.
- `AgentRuntime`: kumulatív input/output tokenkeret, becsült költségkeret és futásidő-korlát; provider hívás előtt és után, valamint tool végrehajtások körül ellenőrzi a kereteket.
- `PostgresAgentJobStore.complete`: a provider/model azonosítót, context hash-t, tokenhasználatot és becsült költséget az agent run rekordba menti.
- A PostgreSQL store claim előtt felismeri a lejárt futásokat; a régi fencing token érvénytelenítése után a taskot újraütemezi, és a próbálkozási limit alapján új attemptet hoz létre.
- További tesztek a kumulatív token- és költségkeretre, a használati provenance mentésére és a lejárt lease recovery lekérdezési útjára.

### M06 állapot pontosítása

| Terület | Jelenlegi állapot |
|---|---|
| DB lease/claim/heartbeat/complete/fail | Első implementáció + unit teszt; valódi PostgreSQL concurrency teszt nyitott |
| Worker lifecycle | Polling loop és graceful stop kész; külön production worker process nyitott |
| Agent run API | Queue/cancel végpont kész; workflow dispatch és runtime bekötés nyitott |
| Tool audit | DB sink implementálva; worker/runtime injektálása nyitott |
| Budget enforcement | Runtime token/költség/idő keretek implementálva; valós provider és tartós, teljes usage accounting integráció nyitott |
| Result/provenance | Agent run provider/model/token/cost/context hash mentés implementálva; artifact store és teljes provenance gráf nyitott |
| Orphan recovery | Lejárt lease helyreállító SQL implementálva; több workeres PostgreSQL integrációs teszt nyitott |

Az M06 elfogadási kapu továbbra sem teljesült. A következő blokkolók: production worker process, valódi provider adapter és runtime wiring, tool audit bekötése, izolált sandbox transport, production credential keyring, teljes DB concurrency/security/E2E teszt.

