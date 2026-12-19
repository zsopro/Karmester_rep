# Karmester – célarchitektúra

**Baseline:** 0.2.0, repositoryba emelt változat  
**Állapot:** logikai rétegmodell rögzítve

## Architektúra-elvek

- Moduláris monolitként induló, később szolgáltatásokra bontható rendszer; az agentek és veszélyes eszközök elkülönített worker/sandbox környezetben futnak.
- A rétegek közötti kommunikáció explicit API- és eseményszerződéseken keresztül történik.
- A belső rétegek nem kerülhetik meg az identity, tenant, policy és audit ellenőrzéseket.
- Az AI döntési javaslatot ad; a Karmester és a determinisztikus validátorok kezelik a hiteles állapotot.
- A UI csak valós, naplózott eseményeket jeleníthet meg.

## A tíz logikai réteg

### L0 – Experience & Interaction
Dashboard, projekt- és munkamenet-kezelő, beszélgetés/fájlimport, jóváhagyás, agent monitor, keresés és navigáció. Nem tartalmazhat üzleti szabályok megkerülésére alkalmas logikát.

### L1 – API, Identity & Tenant Boundary
Hitelesítés, session, tenant feloldás, RBAC/ABAC, objektumszintű hozzáférés, API-szerződés, rate limit és bemenetvalidálás. Minden kérés tenant kontextussal fut.

### L2 – Project Intelligence & Specification
Projektmemória, beszélgetésfeldolgozás, ötlet/döntés/hiba/követelmény, specifikációverzió, forráseredet, munkamenet-állapot és fókuszkezelés.

### L3 – Planning & Dependency Intelligence
Szakaszok, feladatok, DAG, függőségek, elfogadási kritériumok, prioritás, becslés, kockázat, tervmódosítás és hatáselemzés.

### L4 – AI Decision, Provider & Skill Intelligence
Provider/model routing, prompt- és kontextuscsomag, skill registry, AI-feladatértelmezés, javaslatok és output schema validation. AI output nem hiteles projektállapot.

### L5 – Karmester Control Plane & Workflow Orchestration
A Karmester policy-, prioritás-, jóváhagyás- és állapotkonzisztencia-vezérlése; az Orchestrator task lifecycle, ütemezés, retry, checkpoint, pause/resume/cancel és workflow-végrehajtása.

### L6 – Agent Runtime & Tool Execution
Agentek izolált futtatása, tool adapterek, repo/fájl/shell/teszt műveletek, hálózati és erőforráslimitek, sandbox, eredménycsomag. Agent nem férhet hozzá nyers credential értékhez.

### L7 – Repository, Code Intelligence & Integration
Három külön felelősség:
1. Repository Gateway – GitHub és más repository szolgáltatók.
2. Code Intelligence – fájl, AST, szimbólum, függőség, capability és kódegység-index.
3. Change Coordination – lease/lock, patch queue, konfliktusvizsgálat, integráció és provenance.

### L8 – Verification, Quality & Recovery
Syntax/lint/type/unit/contract/integration/regression/build/security ellenőrzés, test coverage matrix, javítás utáni kötelező újraellenőrzés, bizonyítékkezelés és rollback.

### L9 – Platform Foundation & Operations
Keresztmetszeti szolgáltatások: Security & Policy, Persistence & Artifact, Event & Observability, Usage & Billing, Context & Token Optimization, notification, localization/accessibility és capability registry.

## Rétegközi fő határok

- L0 kizárólag API-kon keresztül érheti el a domain műveleteket.
- L1 minden belépési ponton tenantet és jogosultságot érvényesít.
- L2 tárolja a projekt igazságforrásait; L4 csak releváns kivonatot kap.
- L3 adja a végrehajtható tervet; L5 futtatja.
- L4 AI-javaslatot készít; L5/L8 policy és bizonyíték alapján dönt.
- L6 nem lépheti túl a kiosztott eszköz- és fájljogosultságot.
- L7 módosításai provenance rekordot kapnak.
- L8 a végrehajtott ellenőrzés eredményét rögzíti; L9 biztosítja a tartós esemény- és auditinfrastruktúrát.

## Karmester és Orchestrator

- **Karmester:** cél, policy, prioritás, jóváhagyás, globális állapot és konzisztencia.
- **Orchestrator:** konkrét workflow és task életciklus, ütemezés, retry, checkpoint és végrehajtás.

E két szerep logikailag elkülönül, még ha kezdetben ugyanazon alkalmazásmodul része is.

## Fizikai telepítési irány

Első lépésként moduláris monolit és elkülönített worker/sandbox javasolt. A végleges szolgáltatáshatárokat mérés, prototípus és ADR határozza meg; korai mikroszolgáltatás-bontás nem cél.