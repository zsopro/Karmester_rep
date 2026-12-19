# Karmester – architektúra-audit és rétegmodell lezárása

**Audit baseline:** 0.2.0  
**Állapot:** logikai rétegmodell lezárva, fizikai megvalósítás tovább részletezendő

## Audit eredmény
A korábbi rétegfelosztás vegyes absztrakciós szinteket tartalmazott. A 10 rétegű modell egységesítette a felhasználói felület, domain intelligence, orchestration, runtime, repository, verification és platform alaprétegek felelősségeit.

## Véglegesített logikai rétegek
L0 Experience & Interaction  
L1 API, Identity & Tenant Boundary  
L2 Project Intelligence & Specification  
L3 Planning & Dependency Intelligence  
L4 AI Decision, Provider & Skill Intelligence  
L5 Karmester Control Plane & Workflow Orchestration  
L6 Agent Runtime & Tool Execution  
L7 Repository, Code Intelligence & Integration  
L8 Verification, Quality & Recovery  
L9 Platform Foundation & Operations

A részletes felelősségek az `01_TARGET_ARCHITECTURE.md` fájlban találhatók.

## Auditált feloldások
- Karmester és Orchestrator felelőssége elkülönült.
- AI output és hiteles állapot elkülönült.
- Agent runtime és tool execution külön felelősség.
- Repository Gateway, Code Intelligence és Change Coordination külön alkomponens.
- Verification bizonyít, Recovery helyreállít.
- Project Memory őrzi a forrást; Context Optimization feladat-specifikus kivonatot ad.
- API-szintű tenantellenőrzés mellett a kritikus belső műveletek is jogosultságot ellenőriznek.
- Eseménykezelésnél outbox/inbox vagy ekvivalens megbízható minta, idempotencia és deduplikáció szükséges.
- Első telepítési irány moduláris monolit + elkülönített worker/sandbox; a pontos fizikai topológiát prototípus és ADR dönti el.

## Keresztmetszeti ellenőrzési szempontok
- tenant és credential határok;
- audit és provenance;
- idempotencia és retry;
- konzisztens adatmodell és migráció;
- megfigyelhetőség;
- költség- és erőforráskorlát;
- helyreállíthatóság;
- dokumentáció és tesztbizonyíték;
- verziókompatibilitás;
- emberi jóváhagyás és policy.

## Lezárás értelmezése
A logikai architektúra baseline lezárható és a fejlesztés alapjaként használható. Ez nem jelenti az adatmodell, API/event schema, threat model, technológiai stack, SLA/RPO/RTO vagy SaaS üzemeltetés véglegesítését. Ezeket a roadmap megfelelő szakaszában kell lezárni. A nyitott döntések nem blokkolhatják a tőlük független munkát.