# M07–M08 végrehajtási terv

**Repository:** zsopro/Karmester_rep  
**Ág:** sajat_1  
**Állapot:** részletesen tervezett; implementáció csak az M06 és a blokkoló előfeltételek technikai elfogadása után indulhat.  
**Alapelv:** M07 koordinálja a munkát; M08 bizonyítja és hitelesíti az eredményt. Egyik sem veheti át a másik felelősségét.

## Végrehajtási sorrend és függőségek

1. M06 durable run lifecycle, worker és sandbox lezárása.
2. M07.1 központi Orchestrator és task/agent lease.
3. M07.2 agent routing, assignment és collaboration contract.
4. M07.3 file/code-unit lease, patch queue és integrációs queue.
5. M07.4 provenance, konfliktus és terv-újratervezés.
6. M08.1 evidence adatmodell és traceability.
7. M08.2 SelfTest Engine és adapterek.
8. M08.3 acceptance gate és státusz-szabályok.
9. M08.4 checkpoint/recovery/rollback.
10. M07–M08 közös stressz-, security-, E2E- és regressziós elfogadás.

A M07.1 és M08.1 szerződések előkészíthetők párhuzamosan, de a M08 evidence csak ténylegesen végrehajtott M07/M06 műveletekből fogadható el.

# M07 – Multi-agent orchestration & change coordination

## M07.1 Orchestrator control plane

**Cél:** a Karmester maradjon a policy- és döntési központ; az Orchestrator hajtsa végre a workflow-t.

Feladatok:
- workflow run snapshot és verziózott execution policy;
- DAG ready-task kiválasztás és determinisztikus ütemezés;
- atomikus task claim, lease, heartbeat és fencing token;
- worker capacity, agent profile concurrency és tenant/project kvóta;
- pause/resume/cancel és checkpoint;
- retry/backoff, idempotency és deduplikáció;
- transactional outbox/inbox és idempotens event handler;
- strukturált blocker kódok és autonóm továbblépési szabályok.

Elfogadás:
- ugyanazt a taskot konkurens worker nem hajthatja végre érvényes tulajdonjoggal;
- stale worker nem módosíthat státuszt vagy eredményt;
- ismételt event nem okoz duplikált side effectet;
- pause/cancel minden alárendelt futást leállít vagy biztonságos checkpointba visz;
- nem kritikus blocker esetén a független DAG ágak folytatódnak.

## M07.2 Agent assignment és collaboration

Feladatok:
- állandó specialisták és dinamikus task-agentek közös profile contractja;
- capability/skill/model/provider alapján routing;
- task input/output schema és context manifest;
- központi tenant-scoped event bus;
- agent-to-agent közvetlen vezérlés tiltása; kommunikáció csak Orchestratoron keresztül;
- per-agent és per-project párhuzamossági, költség- és időkorlát;
- agent lifecycle események és provenance.

Elfogadás:
- agent csak a kiosztott taskhoz, projekthez, eszközhöz és kontextushoz fér hozzá;
- agent nem adhat más agentnek jogosultságot és nem írhat át workflow policy-t;
- routing determinisztikusan magyarázható, visszajátszható és auditált.

## M07.3 Change coordination

Feladatok:
- fájl- és kódegység-szintű lock/lease, tulajdonos és lejárat;
- monoton fencing token és compare-and-swap verzióellenőrzés;
- patch queue immutable patch artifactokkal;
- patch validation: base SHA, path allowlist, diff méret, whitespace/syntax, policy;
- ütközésészlelés azonos fájl, átfedő kódegység és közös függőség esetén;
- integrációs queue és determinisztikus patch apply sorrend;
- védett branch enforcement; explicit célág, main írás csak külön felhasználói engedéllyel;
- merge előtt build/test gate és rollback pont.

Elfogadás:
- eltérő fájlokon futhat párhuzamos munka;
- azonos fájlon a második írás lease/patch conflict nélkül nem alkalmazható;
- lejárt lease tulajdonosa nem commitolhat;
- sikertelen patch nem hagyhat részlegesen módosított munkafát;
- minden patch eredete, base SHA-ja és integrációs döntése visszakövethető.

## M07.4 Provenance és konfliktuskezelés

Minden változtatás lánca:
requirement → workflow/task → agent run → skill/model/provider → file/code unit → patch → commit → test evidence.

Feladatok:
- stabil FileIdentity és symbol/code-unit azonosítók;
- patch-to-commit és commit-to-task provenance;
- konfliktusok kategorizálása: automatikusan feloldható, újratervezendő, emberi döntést igénylő;
- tervverziózás és hatáselemzés;
- csak az érintett taskok invalidálása; már igazolt, nem érintett munka megőrzése.

Elfogadás:
- minden módosított fájlhoz tartozik task és agent eredet;
- hiányos provenance nem minősül integrálhatónak;
- a konfliktusfeloldás döntése és tesztje auditálható.

## M07.5 Tesztelés

- két agent párhuzamos futtatása külön fájlokon;
- azonos fájlra versengő patch;
- átfedő szimbólum- és függőségütközés;
- lejárt lease, fencing token és stale worker;
- worker crash, retry és idempotency;
- pause/resume/cancel több alárendelt agenttel;
- outbox duplikáció és sorrendhiba;
- tenant/project cross-scope negatív teszt;
- nagy DAG és concurrency stresszteszt.

# M08 – Verification, evidence & recovery

## M08.1 Evidence model

Entitások:
- TestPlan: verziózott tesztcsomag és acceptance criteria.
- TestRun: commit, branch, environment, toolchain és dependency snapshot.
- TestResult: teszteset, státusz, időtartam, hibaosztály és redaktált kimenet.
- EvidenceArtifact: hash, méret, media type, tárolási hely, provenance és retention.
- AcceptanceGate: severity, scope, policy rule, required evidence és resolution.

Elfogadás:
- evidence commithez és futtatási környezethez kötött;
- artifact hash mismatch vagy provenance hiány esetén elutasított;
- tenanton kívüli evidence nem olvasható;
- érzékeny adat és secret nem kerül evidence payloadba.

## M08.2 SelfTest Engine

Adapterek:
- typecheck/lint/build;
- unit/contract/integration;
- migration és RLS;
- security/negative;
- browser E2E (desktop és mobil viewport);
- repository diff/branch policy;
- artifact integrity és reproducibility.

Végrehajtás:
- tesztterv alapján determinisztikus futtatás;
- izolált sandbox és korlátozott hálózat;
- timeout, output cap, költségkeret és cancellation;
- verziózott toolchain/dependency manifest;
- retry csak retryable hibára, változatlan inputnál korlátozottan;
- javítás után kötelező célzott és regressziós újrateszt.

Elfogadás:
- a tesztmotor nem módosíthatja saját maga a hiteles acceptance státuszt;
- a hiányzó teszt nem jelent sikert;
- flaky teszt külön jelölést kap, nem írható át zöldre;
- minden futás reprodukálható paraméterekkel és artifactokkal.

## M08.3 Acceptance gates

Három súlyossági szint:
- CRITICAL: security, tenant isolation, data loss, schema integrity, protected branch, credential leak; blokkol.
- RECOMMENDED: minőségi vagy karbantarthatósági javaslat; rögzítendő, de önmagában nem állítja meg a független munkát.
- INFORMATIONAL: tájékoztatás; nem blokkol.

Hiteles státuszfolyam:
IMPLEMENTED → TECHNICALLY_VERIFIED → USER_VALIDATION_REQUIRED → ACCEPTED.

A Karmester validálja az evidence-et és policy-t; az AI csak javaslatot tehet. Emberi jóváhagyás csak valódi döntési vagy kockázati kapunál kérhető, nem rutinszerű technikai bizonytalanságnál.

## M08.4 Recovery

Feladatok:
- workflow/task/agent checkpoint;
- orphan worker/run felismerése és lease expiry recovery;
- retry idempotency key-jel és retry budgettel;
- commit/patch rollback vagy kompenzáló művelet;
- artifact és evidence integrity ellenőrzés;
- recovery után érintett regressziós csomag automatikus újrafuttatása;
- recovery események auditálása.

Elfogadás:
- recovery nem írhatja felül másik érvényes worker munkáját;
- rollback kizárólag rögzített checkpointig történhet;
- recovery után kritikus teszt hiányában nincs TECHNICALLY_VERIFIED állapot.

## M08.5 Tesztelés

- hamis/hiányzó evidence elutasítása;
- hash mismatch és provenance tampering;
- kritikus gate blokkolás, ajánlott/információs gate nem blokkol;
- flaky és timeout tesztek kezelése;
- retry/rollback/checkpoint;
- orphan worker recovery;
- secret redaction és tenant-scope negatív teszt;
- teljes regression, security és desktop/mobile E2E;
- reprodukálható CI evidence.

# Közös minőségi és biztonsági kapuk

- minden DB-objektum tenant RLS-sel védett és nem-superuser teszt szerepkörrel ellenőrzött;
- minden író API auth, CSRF, permission és rate limit kontroll alatt;
- minden worker művelet lease/fencing tokennel védett;
- minden futás idő-, token-, költség- és outputlimites;
- minden secret csak Credential Broker callbacken belül érhető el;
- prompt és repository tartalom nem megbízható adatként kezelendő;
- AI-output nem írhat közvetlenül hiteles workflow/acceptance státuszt;
- audit/provenance nem tartalmazhat nyers secretet vagy indokolatlan személyes adatot;
- CI: frozen install, migráció, typecheck, unit, integration, security, build;
- E2E: desktop és mobil frontend, auth, projekt, workflow, agent run, approval, audit és recovery.

# M07–M08 release/acceptance kapu

A szakasz csak akkor zárható le, ha:
1. minden kritikus elfogadási kritérium TECHNICALLY_VERIFIED;
2. a párhuzamosítási és race-condition tesztek zöldek;
3. a security regresszió zöld;
4. az evidence visszakereshető és hash-ellenőrzött;
5. a recovery próbák bizonyítottak;
6. dokumentáció, API contract és execution state egyezik a kóddal;
7. a felhasználói validáció külön megtörtént.

## Javasolt implementációs csomagok

- **M07-A:** Orchestrator, scheduler, task claim, outbox, pause/resume/cancel.
- **M07-B:** agent routing, task-agent és specialist collaboration.
- **M07-C:** file lease, patch queue, conflict detection, integration queue.
- **M07-D:** provenance és tervhatás-elemzés.
- **M08-A:** evidence schema, artifact store és traceability.
- **M08-B:** SelfTest Engine és adapterek.
- **M08-C:** acceptance gate policy és státuszverifikáció.
- **M08-D:** checkpoint, recovery, rollback és regressziós újrateszt.

A csomagok függőséghelyesen készülnek el; nem a roadmap százaléka, hanem az elfogadási bizonyíték határozza meg a kész állapotot.
