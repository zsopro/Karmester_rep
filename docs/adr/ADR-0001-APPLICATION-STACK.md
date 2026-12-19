# ADR-0001 – Alkalmazásstack és monorepo

- **Státusz:** proposed – felhasználói jóváhagyás és prototípus előtt nem végleges.
- **Kapcsolódó szakasz:** M00
- **Cél:** teljes Karmesterhez bővíthető, típusbiztos, tesztelhető és költséghatékony fejlesztési alap.

## Kontextus
A Karmester webes SaaS, API, háttérfolyamatok, agent runtime, GitHub adapterek, eseménykezelés, dashboard és később helyi runtime komponenseket igényel. A közös szerződések és típusok miatt előnyös lehet a TypeScript-alapú közös ökoszisztéma.

## Javasolt irány

| Terület | Javaslat | Indok |
|---|---|---|
| Nyelv | TypeScript | közös típusok frontend, API és worker között |
| Monorepo | pnpm workspaces | közös csomagok és kontrollált függőségek |
| Frontend | React + Vite | interaktív dashboard, gyors fejlesztés |
| Backend API | Node.js + Fastify | könnyű, explicit API réteg |
| Adatbázis | PostgreSQL | tranzakciók, relációk, JSON mezők, megbízható migráció |
| Adat-hozzáférés | Drizzle vagy Prisma – prototípus alapján | típusbiztos lekérdezés és migráció |
| Queue/worker | Redis + BullMQ – későbbi prototípus | háttérfeladatok, retry és ütemezés |
| Validáció | Zod vagy TypeBox | API és konfigurációs schema |
| Teszt | Vitest + Playwright | unit/integration és böngészős E2E |
| CI | GitHub Actions | repositoryba integrált pipeline |
| Lokális szolgáltatások | Docker Compose | reprodukálható adatbázis és queue |

## Alternatívák
- NestJS: erősebb keretrendszer-konvenciók, de nagyobb keret és absztrakció.
- Python backend: erős AI/ML ökoszisztéma, de külön nyelvi határ a webes réteggel.
- Több repository: tisztább különálló kiadások, de kezdetben több integrációs költség.
- Közvetlen mikroszolgáltatások: korai szakaszban jelentős üzemeltetési többlet.

## Döntési javaslat
Elsőként TypeScript monorepo, moduláris monolit API és külön worker folyamat. Az agentek később izolált sandboxban futnak. A belső modulhatárok már a kezdetektől explicit interfészeket használnak.

## Kötelező prototípusok
1. API + PostgreSQL tranzakció és migráció.
2. Worker/queue retry és idempotencia.
3. Tenant-scope adatlekérdezés és negatív izolációs teszt.
4. Monorepo build, lint, typecheck és unit teszt.
5. Strukturált log és trace átadása API → worker között.

## Elfogadási kritérium
A stack csak akkor válik `accepted` státuszúvá, ha a prototípusok eredményeit dokumentáltuk, a fő trade-offokat áttekintettük, és a felhasználó jóváhagyta. Addig ez ajánlás, nem végleges technológiai döntés.