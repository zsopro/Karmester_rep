# Karmester – agent, skill és orchestration

## Agentmodell
Hibrid rendszer:
- állandó specialisták stabil felelősséggel;
- dinamikus task-agentek egy konkrét feladat végrehajtására.

Új munkakör esetén inkább új specialistát vagy task-agentet hozunk létre, mint egy meglévő szerepkört korlátlanul túlterhelünk. A projekt-specifikus tudás központilag marad, az agent csak szükséges kontextust kap.

## Skill Engine
A skill tudáscsomag, eljárásrend, eszközkészlet, validációs szabály vagy sablon lehet; nem feltétlenül új modell. Példák: programozás, UX, biztonság, jog, domainismeret, tesztelés.

Minden skill:
- verziózott;
- eredet- és megbízhatósági szinttel rendelkezik;
- jogosultsági határokkal és tesztelési kritériummal bír;
- külső utasításait és szkriptjeit biztonságosan kell kezelni;
- teljesítménye mérhető feladattípusonként.

## Párhuzamosítás
A cél nem a lehető legtöbb agent, hanem független feladatok biztonságos egyidejű végrehajtása. A DAG és az interfészszerződések határozzák meg a párhuzamosíthatóságot.

- Agentek egymást közvetlenül nem irányítják.
- Információáramlás főként Karmesteren/Orchestratoron keresztül történik.
- Minden agent korlátozott fájl-, tool-, hálózati, idő- és költségkeretet kap.
- Kész és igazolt komponens újrafejlesztés helyett ellenőrzött függőségként használható.
- Ugyanazon fájl érintése nem blokkol automatikusan minden párhuzamos munkát.

## Fájlkoordináció
Priority-Based File Coordination:
- prioritás és függőség szerinti sorrendezés;
- ideiglenes lease/lock lejárattal;
- patch-alapú munka;
- külön kódegységek párhuzamos patch-elése, ha bizonyíthatóan nem ütköznek;
- integráció előtti konfliktusvizsgálat;
- lock lejárat és crash recovery;
- várakozó agent más független feladaton dolgozhat.

## Agent eredménycsomag
Minden futás adjon:
- task és requirement ID;
- módosított fájlok/kódegységek;
- patch/commit hivatkozás;
- használt skill és verzió;
- modell/provider azonosító, titok nélkül;
- végrehajtott tesztek és eredmények;
- ismert korlátok, nyitott kérdések;
- becsült és tényleges token/idő/költség.

## Code Provenance
Git commit szerzői adata nem elég. Karmester hitelesített módosítási rekordot tart fenn, amely összeköti az agentet, taskot, skillt, modellt, fájlt/kódegységet, patch-et, commitot és teszteket.