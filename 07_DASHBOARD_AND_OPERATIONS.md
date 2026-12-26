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

## NÓRA-szerű vizuális vezérlőközpont – megvalósítási pontosítás

A vizuális megjelenés lehet futurisztikus és animált, de a felület minden állapotjelzése kizárólag hiteles, visszakereshető rendszeradatból származhat. A látvány nem helyettesíti a működő orchestrationt, a metrikákat vagy az auditot.

### Elrendezési rétegek

1. **Központi Karmester-nézet**
   - aktív projekt és munkamenet;
   - globális állapot és aktuális fókusz;
   - döntésre váró jóváhagyások;
   - Orchestrator és futtatási környezet állapota.
2. **Agent- és workflow-hálózat**
   - specialisták és dinamikus task-agentek;
   - agent–task–projekt kapcsolatok;
   - függőségi DAG és párhuzamos munkafolyamatok;
   - valós eseményekből animált kapcsolatok.
3. **Operációs és erőforrás-sáv**
   - CPU/RAM/GPU csak akkor, ha az adott futtatási környezet ténylegesen szolgáltat ilyen metrikát;
   - worker, queue, lease és heartbeat;
   - token-, idő-, modell-, API- és infrastruktúra-költségek;
   - hibák, riasztások és diagnosztikai naplók.

### Kötelező adat- és státuszszabályok

- Minden kijelzett állapothoz legyen forrás, időbélyeg és – ahol értelmezhető – projekt-, task-, run- vagy trace-azonosító.
- Az agent „aktív” állapotát heartbeat/lease és futó run igazolja; a puszta UI-animáció nem.
- A kommunikációs vonal csak tényleges, naplózott event idején jelezhet adatmozgást.
- A teszt sikerességét futási evidence igazolja; a build siker önmagában nem jelent elfogadást.
- A készültség követelmény- és elfogadási kritérium-alapú, nem becsült százalékból származik.
- A mért, becsült, hiányzó és szimulált adatok vizuálisan és szövegesen különüljenek el.
- Elavult vagy megszakadt adatkapcsolat esetén a felület „elavult”, „kapcsolat megszakadt” vagy „ismeretlen” állapotot mutasson; nem tarthat fenn megtévesztő élő jelzést.
- Az event stream csak frissítési csatorna: induláskor és újracsatlakozáskor API/snapshot az igazságforrás, az eventek pedig idempotensek és deduplikálhatók legyenek.

### Interakció és biztonság

- Agent pause/resume/cancel, task-átadás és módosítás csak policy-ellenőrzött API-művelet lehet.
- A felhasználói jóváhagyást igénylő műveletek külön, jól látható várakozó állapotot kapjanak.
- Titkok, credentialök és érzékeny payloadok nem jelenhetnek meg a dashboardon vagy a diagnosztikai naplóban.
- Minden beavatkozás auditált legyen, a kezdeményezővel, céllal, időponttal és eredménnyel.
- Mobilon a hálózati nézet összecsukható, a fő állapotok és riasztások elsődlegesek.

### Vizuális irány

A központi vezérlő köré rendezett agenthálózatot animált, színátmenetes Workflow Routing Map egészítse ki. A meglévő sötét navy, lila, kék, türkiz és zöld paletta használható. Az animáció kizárólag valós állapotváltozást vagy adatáramlást jelezhet; dekoratív mozgás nem keltheti aktív működés látszatát.

### Bevezetési függőség és elfogadási kapu

A dashboard teljes, élő agentnézete az M09 szakasz része. A jelenlegi M06 véglegesítése, majd az M07 orchestration és az M08 SelfTest/evidence/recovery szükséges előfeltétel. A felület tervezése és statikus prototípusa előkészíthető, de élő működésként csak a tényleges API-, event-, audit- és metrikaforrások bekötése után jelölhető.

M09 elfogadási minimum:
- reconnect után snapshotból helyreálló állapot;
- valós agent/task/run események megjelenítése;
- hibás, késő vagy duplikált eventek biztonságos kezelése;
- jogosulatlan beavatkozás elutasítása és auditja;
- mért/becsült/szimulált adat egyértelmű megkülönböztetése;
- mobil és asztali használhatósági, valamint regressziós tesztek.
