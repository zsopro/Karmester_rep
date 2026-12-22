# Command & Execution Policy Engine

**Állapot:** architekturális specifikáció – implementációra előkészítve

## 1. Alapelv
A parancs nem egyszeri chat-prompt, hanem verziózott policy-profil. A workflow indításakor rögzül a profil verziója és checksumja; a Prompt Composer minden AI-task előtt összeállítja a releváns utasítást. A policy nem írhatja felül a tenant-, jogosultsági, credential-, branch-, budget- vagy biztonsági invariánsokat.

## 2. Beépített parancsok
- TELJES VÉGREHAJTÁS!: felmérés, tervezés, implementáció, integráció, teszt, javítás, dokumentáció és automatikus továbblépés.
- FELTÁRÓ MÓD!: teljes kód-, függőség-, architektúra-, biztonság- és tesztlefedettség-vizsgálat, bizonyítékos hiánylistával.
- BIZTONSÁGI AUDIT!: threat model, jogosultság, tenant izoláció, input/output határok és negatív tesztek.
- TELJES TESZTELÉS!: unit, contract, integration, E2E, migration, regression és build.
- HIBAKERESÉS ÉS JAVÍTÁS!: reprodukálás, gyökérok, javítás, célzott és regressziós újrateszt.
- DOKUMENTÁCIÓ VÉGLEGESÍTÉSE!: API, architektúra, üzemeltetés, döntések és execution state összehangolása.
- KIADÁSRA ELŐKÉSZÍTÉS!: release checklist, migration/backup/rollback, artifact és deployment ellenőrzés.

A parancsok komponálhatók. A TELJES VÉGREHAJTÁS alapértelmezésben meghívja a tesztelési, biztonsági és dokumentációs alfolyamatokat is.

## 3. Prompt Composer
Minden AI-hívás négy rétegből épül fel:
1. Platform invariánsok: tenant izoláció, credential-kezelés, branch policy, tool permission és biztonsági korlátok.
2. A workflow indításakor rögzített parancsprofil és policy-verzió.
3. Task contract: cél, bemenet, megengedett fájlok/eszközök, függőségek és acceptance criteria.
4. Élő állapot: előző eredmények, hibák, tesztbizonyítékok, retry számlálók és következő lépés.

A parancsprofil workflow-snapshotként rögzül. A későbbi profilváltozás nem módosíthat futó workflow-t csendben. Provider oldali prompt caching optimalizáció lehet, de a helyesség nem függhet tőle.

## 4. Algoritmikus és AI-feladatok szétválasztása
A Task Planner minden taskhoz execution_kind értéket rendel:
- deterministic: algoritmus, validátor, adattranszformáció, migrációs ellenőrzés és tesztfuttatás; AI nélkül fut.
- ai_assisted: AI elemzést/generálást végez, az eredményt determinisztikus validátor ellenőrzi.
- ai_required: követelményértelmezés, architekturális alternatívák vagy nem determinisztikus kódgenerálás.
- human_decision: kizárólag kifejezetten fenntartott emberi döntés; nem lehet általános bizonytalansági menekülőút.

## 5. Megállási szabályok
TELJES VÉGREHAJTÁS módban a workflow nem kérhet emberi döntést pusztán azért, mert több elfogadható technikai megoldás létezik. Ilyenkor dokumentált preferencia alapján a legkisebb kockázatú megoldást választja, rögzíti az indokot, majd folytatja.

Kötelező megállás: jelentős adatvesztési kockázat; előzetesen nem engedélyezett production módosítás; jogosulatlan secret/személyesadat-hozzáférés; tenant/jogosultsági határ átlépése; jóváhagyott specifikációt érdemben módosító konfliktus; hard budget limit; hiányzó kritikus jogosultság.

Nem blokkoló: nem kritikus információ hiánya (konzervatív alapértelmezés); több egyenértékű megoldás (döntési napló); átmeneti providerhiba (backoff/retry/fallback); teszthiba (javítási ciklus); egy task blokkolódása (független DAG-ágak folytatása).

Szabad szöveges AI-állítás önmagában nem hozhat létre AWAITING_APPROVAL állapotot. A blocker kódot a policy engine validálja.

## 6. Elakadásmegelőző workflow
Minden taskhoz heartbeat, lease expiry, maximum futásidő, retry budget és progress deadline tartozik. Timeout után recovery vagy engedélyezett alternatív út következik; nincs korlátlan várakozás.

Strukturált blocker mezők: blocker_code, severity, recoverability, owner, affected_task, evidence és required_action. Példakódok: CRITICAL_SECURITY, DATA_LOSS_RISK, SPEC_CONFLICT, MISSING_CREDENTIAL, TRANSIENT_PROVIDER_FAILURE, TEST_FAILURE, BUDGET_EXCEEDED, DEPENDENCY_BLOCKED.

## 7. Dashboard és nyomon követhetőség
A dashboard mutassa az aktív parancsot és verziót, autonómia szintet, aktuális taskot és végrehajtót, retry/fallback számlálót, blokkolás okát, helyreállítási utat és következő automatikus lépést. A normál automatikus továbblépés nem kér értesítés-jóváhagyást; az értesítési preferencia és a végrehajtási approval policy külön marad.

## 8. Javasolt adatmodell
- command_profiles: scope, key, version, prompt template, policy JSON, enabled.
- workflow_command_snapshots: workflow run, profile/version, resolved policy, checksum.
- task_execution_policy: execution_kind, autonomy, timeout, retry budget, budget, fallback policy.
- workflow_blockers: code, severity, recoverability, affected task, evidence, resolution.
- execution_decisions: választott opció, alternatívák, indoklás, policy rule és provenance.

Minden tenant rekord RLS-védett. Tenant saját parancsprofilt csak szigoríthat, platforminvariánst nem gyengíthet.

## 9. Elfogadási tesztek
1. Nem kritikus hiányzó adatnál feltételezést rögzít és továbbmegy.
2. Több elfogadható megoldásnál preferencia alapján választ és döntést naplóz.
3. Providerhiba retry/fallback után nem állítja le a független taskokat.
4. Egy blokkolt task nem blokkolja a DAG független ágait.
5. Kritikus security/data-loss/spec gate megállítja a megfelelő scope-ot.
6. AI nem adhat saját magának approvalt vagy verified státuszt.
7. Futás közben a workflow változatlan policy-snapshotot használ.
8. Lejárt lease után stale worker nem commitolhat eredményt.
9. Minden automatikus döntés és megállás visszakövethető.

## 10. Bevezetési sorrend
1. Policy contract és validált sémák.
2. Prompt Composer és workflow snapshot.
3. Stop-policy és blocker classifier.
4. Scheduler retry/fallback/timeout/lease integráció.
5. Dashboard parancs- és blokkolás-megjelenítés.
6. Negatív és E2E tesztek, majd beépített profilok véglegesítése.