# ADR-0001 – Alkalmazásstack és monorepo

- **Státusz:** accepted – a felhasználó jóváhagyta az alap technológiai irányt.
- **Kapcsolódó szakasz:** M00
- **Döntés dátuma:** 2026-12-19
- **Cél:** teljes Karmesterhez bővíthető, típusbiztos, tesztelhető és költséghatékony fejlesztési alap.

## Kontextus
A Karmester webes SaaS, API, háttérfolyamatok, agent runtime, GitHub adapterek, eseménykezelés, dashboard és később helyi runtime komponenseket igényel. A közös szerződések és típusok miatt előnyös a TypeScript-alapú közös ökoszisztéma.

## Elfogadott technológiai irány

| Terület | Elfogadott irány | Megjegyzés |
|---|---|---|
| Nyelv | TypeScript | közös típusok frontend, API és worker között |
| Monorepo | pnpm workspaces | közös csomagok és kontrollált függőségek |
| Frontend | React + Vite | interaktív dashboard |
| Backend API | Node.js + Fastify | explicit, moduláris API-réteg |
| Adatbázis | PostgreSQL | tranzakciók, relációk és migrációk |
| Adat-hozzáférás | Drizzle vagy Prisma | a prototípus eredménye választ közülük |
| Queue/worker | Redis + BullMQ | a queue-prototípus és terhelési igény alapján véglegesítendő |
| Validáció | Zod vagy TypeBox | közös API- és konfigurációs sémák |
| Teszt | Vitest + Playwright | unit/integration és böngészős E2E |
| CI | GitHub Actions | repositoryba integrált pipeline |
| Lokális szolgáltatások | Docker Compose | reprodukálható adatbázis és queue |

## Döntés
A Karmester egy pnpm workspaces alapú TypeScript monorepo-ban indul. A backend moduláris monolitként, külön worker-folyamatokkal épül fel. A frontend React + Vite alapú. A későbbi agentek elkülönített, korlátozott jogosultságú sandboxban futnak.

A logikai modulhatárok már a kezdetektől explicit interfészeket használnak. A monorepo nem jelenthet korlátlan keresztmodul-importot: a függőségi irányokat külön szabályok védik.

## Tudatosan nyitva hagyott részletek
Az alapirány elfogadása nem helyettesíti a technikai bizonyítást. Az alábbi választásokat célzott prototípusokkal kell lezárni:
- Drizzle vagy Prisma;
- Zod vagy TypeBox;
- Redis + BullMQ pontos bevezetési pontja és működési modellje;
- PostgreSQL migrációs, tranzakciós és tenant-scope mintái.

## Kötelező prototípusok és elfogadási bizonyítékok
1. API + PostgreSQL tranzakció és migráció.
2. Worker/queue retry, idempotencia és leállítási viselkedés.
3. Tenant-scope adatlekérdezés és negatív izolációs teszt.
4. Monorepo build, lint, typecheck és unit teszt.
5. Strukturált log és trace átadása API → worker között.

Minden prototípus eredménye, korlátja és döntése ADR-ben vagy az M00 tesztjegyzőkönyvben rögzítendő.

## Következmények
- A tényleges alkalmazáskód megkezdhető.
- A projektstruktúra és a közös csomagok a TypeScript monorepo elvére épülnek.
- A nyitva hagyott technikai részleteket nem szabad bizonyíték nélkül véglegesnek feltüntetni.
- A stack elfogadása önmagában nem jelenti az M00 lezárását.
