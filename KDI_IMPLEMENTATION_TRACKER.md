# KDI – Implementációs állapot és végrehajtási tracker

**Verzió:** 0.1.0  
**Dátum:** 2026-12-26  
**Repository:** `zsopro/Karmester_rep`  
**Ág:** `sajat_1`  
**Specifikáció:** [KDI_INTELLIGENT_DEVELOPMENT_SPECIFICATION.md](KDI_INTELLIGENT_DEVELOPMENT_SPECIFICATION.md)

> Ez a tracker a ténylegesen ellenőrizhető implementációt választja el a specifikációban leírt célállapottól. A forrásfájl jelenléte önmagában nem jelent elfogadást.

## 1. Mostani implementációs kör

### KDI-01 – Discovery domain alapok
- [x] Követelmény- és kérdésállapotok típusdefiníciója.
- [x] Követelménydraft validálása, forrásazonosító és időbélyeg ellenőrzése.
- [x] Bizonyossági érték 0–1 tartományellenőrzése.
- [x] A draft nem állíthatja saját magáról, hogy jóváhagyott.
- [x] Kérdésopciók, duplikáció és válaszmetaadat ellenőrzése.
- [x] Válasz rögzítése csak deklarált opcióra, emberi döntéshozóval és időbélyeggel.
- [ ] Tartós adatbázis-entitások, migráció és RLS.
- [ ] API-végpontok, audit és UI.
- [ ] Beszélgetés-/hangforrásból történő extraction adapter és confidence policy.
- [ ] Konfliktuskezelés és forráshely-precizitás.

### KDI-02 – Lokális blokkolás és független task-futtatás alapjai
- [x] HARD / SOFT / INFORMATIONAL függőségi típusok.
- [x] Kérdéshez kötött, task-szintű blocker.
- [x] Független taskok runnable állapotának kiszámítása.
- [x] HARD függőség sikertelen előfeltételének blokkolása.
- [x] SOFT függőség csak explicit, jóváhagyott feltételezéssel hagyható figyelmen kívül.
- [x] Downstream taskok kiszámítása; információs élek kizárása.
- [ ] A meglévő workflow_tasks/task_dependencies adatmodell migrációja.
- [ ] Task checkpoint, pause/release lease és resume API integráció.
- [ ] Kérdésfeloldás utáni DAG újraértékelés és scheduler esemény.
- [ ] PostgreSQL concurrency/race-condition és E2E tesztek.

### KDI-04 – Readiness Gate algoritmikus alap
- [x] Kritikus, feltételes és információs ellenőrzési szintek.
- [x] READY / READY_WITH_CONDITIONS / BLOCKED állapot számítása.
- [x] Kritikus kapu csak SYSTEM/HUMAN által hitelesített bizonyítékkal teljesíthető; AI vagy hiányzó verifier blokkol.
- [x] PASS állapothoz bizonyítékhivatkozás, NOT_APPLICABLE állapothoz indoklás kell.
- [ ] Projektprofil-alapú check katalógus és kapu API.
- [ ] Szakasz/task scope és lokális gate integráció.
- [ ] Felhasználói jóváhagyási UI és audit.

### Ellenőrzés
- [x] Discovery és orchestration unit tesztek hozzáadva.
- [ ] A GitHub Actions CI futás befejezése és eredményének ellenőrzése (az utolsó futás még pending).
- [ ] Teljes workspace typecheck/test/build bizonyíték.
- [ ] Valódi PostgreSQL RLS és párhuzamos worker integrációs teszt.

## 2. Következő munkacsomagok

| Azonosító | Munkacsomag | Előfeltétel | Állapot |
|---|---|---|---|
| KDI-01B | Discovery DB modell, migráció, RLS és API | M02 schema + auth | PLANNED |
| KDI-02B | Task dependency típusok, blocker, checkpoint és resume | M03/M06 worker | PLANNED |
| KDI-03 | Dinamikus agent assignment és lifecycle | M06 verified | PLANNED |
| KDI-04 | Project Readiness Gate és Context Router | KDI-01/02 | PLANNED |
| KDI-05 | Parancsregiszter és állandó parancspanel | API + UI | PLANNED |
| KDI-06 | Élő projekt/agent gráf és háromszintű drill-down | Event snapshot/API | PLANNED |
| KDI-07 | Folyamatos felügyelet, findingek és automatikus ellenőrzések | KDI-04/06 + M08 | PLANNED |
| KDI-08 | Többnyelvű STT/dialogue/TTS adapterek | Provider interface + privacy | PLANNED |
| KDI-09 | Teljes traceability, security, stressz és E2E elfogadás | KDI-01–08 | PLANNED |

## 3. Kritikus integrációs előfeltételek

A 2026-12-26-i repository-állapot szerint az M06_FINALIZATION_TRACKER és PROJECT_EXECUTION_STATE továbbra is nyitottként tartja számon:
- AgentRuntime/ProviderRegistry/ToolRegistry/SandboxRunner production API/worker bekötése.
- Tartós agent worker process, teljes orphan recovery és valós DB concurrency teszt.
- Production Credential Broker keyring integráció.
- Izolált container/microVM sandbox transport és negatív security tesztek.
- Workflow → agent → provider → tool → sandbox → result → audit E2E.
- M03 scheduler/gate/lease és M04 repository gateway/branch enforcement előfeltételek.

A KDI task-resume és dinamikus agent lifecycle nem jelölhető késznek, amíg ezek a meglévő végrehajtási határok nincsenek ténylegesen bekötve és ellenőrizve.

## 4. Állapotjelölés

- `IMPLEMENTED`: forráskód elkészült.
- `CI_PENDING`: automatikus ellenőrzés fut.
- `TECHNICALLY_VERIFIED`: a releváns tesztek és build bizonyítják.
- `USER_VALIDATION_REQUIRED`: technikai ellenőrzés megvan, felhasználói teszt szükséges.
- `ACCEPTED`: az elfogadási kritériumok teljesültek és jóváhagyottak.

## 5. Változásnapló

### 2026-12-26 – KDI core primitives
- `packages/planning/src/discovery.ts`: követelménydraft, kérdés, emberi döntés és validáció.
- `packages/planning/src/orchestration.ts`: lokális blocker, függőségi típusok, runnable task és downstream számítás.
- `packages/planning/tests/discovery.test.ts`: discovery és explicit jóváhagyás tesztek.
- `packages/planning/tests/orchestration.test.ts`: lokális blokkolás, független ág, soft assumption és downstream tesztek.
- `packages/planning/src/readiness-gate.ts`: determinisztikus projektkapu kiértékelő.
- `packages/planning/tests/readiness-gate.test.ts`: gate státusz és kritikus AI-bizonyíték tesztek.
- `packages/planning/src/index.ts`: új modulok exportja.

**Fontos:** ez algoritmikus/domain alap, nem tartós, többworkeres workflow-végrehajtás. A DB/API/scheduler integráció még hátravan.
