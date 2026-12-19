# Karmester – dashboard és operáció

## Dashboard nézetek
- Projektportfólió és projektállapot.
- Specifikáció, szakaszok és függőségi DAG.
- Aktív munkamenet és fókusz.
- Agentek, skilljeik, feladataik, állapotuk és előrehaladásuk.
- SelfTest, minőségi kapuk és hibák.
- Token-, modell-, infrastruktúra- és külső API-költség.
- GitHub branch/commit/PR és integrációs állapot.
- Audit, jóváhagyások és nyitott emberi feladatok.

## Élő agent dashboard
Felül központi AI, alatta Karmester, majd agentek és ellenőrző komponensek. A kapcsolatokat animált vonalak és adatpontok jelzik, de kizárólag valós események alapján.

Kattintható esemény részletei:
- küldő és fogadó;
- task/requirement ID;
- időpont;
- payload összefoglaló és jogosultság esetén részlet;
- státusz és következő lépés.

Agent műveletek: pause, resume, cancel, task módosítás vagy átadás, policy-ellenőrzés mellett.

## Valós idejű adat
Az event stream nem az igazságforrás. Újracsatlakozáskor snapshot/API olvasás kell. Az események legyenek idempotensek, deduplikálhatók és visszakereshetők.

## Operáció
- strukturált logok és trace ID;
- külön normál eseménynapló és részletes diagnosztikai napló;
- metrikák, riasztások és költségkeretek;
- backup/restore próba;
- worker- és queue-felügyelet;
- hibaköltségvetés és incidensfolyamat.

## Költségfigyelés
Bemeneti, kimeneti és cache tokenek; modell/provider költség; futásidő; CI; infrastruktúra és külső API külön mérendő. A becslés optimista/reális/magas tartományban jelenjen meg, és a tényleges adatokkal folyamatosan frissüljön.