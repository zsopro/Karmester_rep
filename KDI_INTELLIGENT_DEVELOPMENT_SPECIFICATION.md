# KDI – Karmester Development Intelligence
## Intelligens projektfeltárás, párhuzamos agentkoordináció és folyamatos projektfelügyelet – műszaki specifikáció

**Dokumentumverzió:** 1.0.0-draft  
**Állapot:** specifikációs javaslat, implementációra bontandó  
**Repository:** `zsopro/Karmester_rep`  
**Célág:** `sajat_1`  
**Kapcsolódó baseline:** Karmester Master Specification 0.3.0-draft, célarchitektúra 0.2.0, Command & Execution Policy Engine  
**Nyelv:** magyar

---

## 1. Cél és hatókör

A KDI (Karmester Development Intelligence) a Karmester központi projektintelligencia- és fejlesztésirányítási képessége. A felhasználó ötletétől a specifikáción, tervezésen és végrehajtáson át a tesztelt, dokumentált és karbantartott eredményig koordinálja a projekt teljes életciklusát.

A KDI nem különálló chatbot és nem egyszeri projektindító kérdőív. Folyamatosan működő, projektkontextust értelmező vezérlési képesség, amely:
- felismeri a projekt típusát, célját, korlátait és a hiányzó információkat;
- a projekttípushoz illő kérdéseket és vizsgálatokat indít;
- feltárja a funkcionális, technikai, működési, biztonsági, jogi, adatvédelmi és minőségi követelményeket;
- a felhasználói döntéseket, javaslatokat, feltételezéseket és elutasításokat szigorúan elkülöníti;
- követelményekből és függőségekből végrehajtható feladatgráfot épít;
- dinamikusan hoz létre és rendel feladatokat specialistákhoz és task-agentekhez;
- egy kérdés miatt csak az érintett feladatot vagy függőségi ágat állítja meg;
- a független feladatokat tovább futtatja;
- a válasz beérkezésekor folytatja a megfelelő checkpointból a blokkolt munkát;
- valós eseményekből élő, kattintható és tömör projektáttekintést ad;
- szöveges és többnyelvű hangalapú interakciót támogat;
- minden követelményt, döntést, feladatot, kódváltozást és tesztbizonyítékot összekapcsol.

A KDI a meglévő tízrétegű Karmester-architektúrába illeszkedik. Nem helyettesíti a Karmester Control Plane-t, az Orchestrator-t, a Project Memory-t vagy a Command & Execution Policy Engine-t; ezek együttműködését teszi intelligensebbé.

## 2. Kötelező alapelvek és invariánsok

1. **A felhasználói döntés nem következtethető ki.** Egy jóváhagyott fizetési rendszer nem jelenti a kriptovalutás fizetés jóváhagyását. Az AI-javaslat, a feltételezés és a felhasználói döntés külön rekord és külön állapot.
2. **A kérdés lokálisan blokkol.** Egy nyitott kérdés kizárólag azokat a taskokat blokkolja, amelyeknek a válasz valódi előfeltétele. A független DAG-ágak folytatódnak.
3. **A fejlesztés nem indulhat rendezetlen alapokon.** A projektindítási kapu a célok, scope, architektúrahatárok, kritikus kockázatok, függőségek, jogosultságok és végrehajtási terv minimumát ellenőrzi. Nem követeli meg minden jövőbeli részlet előzetes kitalálását.
4. **A jóváhagyott specifikáció az irányadó.** AI vagy agent nem írhatja át csendben. Változtatás hatáselemzést, új specifikációverziót és az előírt jóváhagyást igényel.
5. **Az AI javasol, a rendszer validál.** AI-kimenet önmagában nem hozhat létre hiteles követelmény-jóváhagyást, tesztbizonyítékot vagy elfogadott státuszt.
6. **A párhuzamosítás függőség- és ütközésalapú.** Nem az agentek száma, hanem a biztonságosan függetleníthető munkák száma határozza meg a párhuzamosságot.
7. **A dokumentáció és a strukturált adat együtt frissül.** A gépi igazságforrás strukturált, verziózott adat; a Markdown dokumentumok emberileg olvasható nézetek és exportok.
8. **Minden eredmény bizonyítékhoz kötött.** Implementált, technikailag ellenőrzött, felhasználói tesztet igénylő és elfogadott állapot nem keverhető.
9. **Biztonság és adatizoláció alapértelmezett.** Tenant-scope, RBAC/ABAC, sandbox, credential broker, audit és költségkorlát minden agentre érvényes.
10. **A felhasználó irányít, de nem mikromenedzsel.** A Karmester automatikusan elvégezheti az előre engedélyezett, visszafordítható és alacsony kockázatú lépéseket; kritikus vagy üzleti döntést igénylő ponton kérdez.

## 3. Fő komponensek és felelősségek

### 3.1 Discovery Engine – adaptív projektfeltárás
A projektötletet és a későbbi változtatásokat tématerületekre bontja. Projektprofilok, követelménytaxonómia, kérdéskatalógus és AI-alapú hiányfelismerés alapján kérdez. A kérdések nem fix kérdőívből, hanem a már ismert válaszokból, projektkategóriából, kockázatból és függőségekből származnak.

### 3.2 Requirement & Decision Engine
A beszélgetésekből ötletet, követelményt, döntést, elutasítást, feltételezést, nyitott kérdést és kockázatot képez. Forrást, bizonyosságot, jóváhagyót, időpontot és hatókört tárol. Ellentmondás esetén nem ír felül automatikusan korábbi döntést.

### 3.3 Dependency & Planning Engine
Követelményeket, feladatokat, döntési kérdéseket, interfészeket, teszteket és kiadási kapukat irányított aciklikus gráfba (DAG) szervez. Megállapítja, mi futhat párhuzamosan, mi blokkolt, és mi indítható el a még nyitott kérdések mellett.

### 3.4 Risk & Compliance Engine
Projektprofilhoz igazított kockázatfeltárást végez: kiberbiztonság, adatvédelem, jog, licencek, működtetés, hozzáférhetőség, teljesítmény, pénzügyi és reputációs kockázatok. Az AI kutathat és javasolhat; a jogi megfelelőség végső igazolása nem AI-állításból következik.

### 3.5 Readiness Gate Engine
A projekt- és szakaszindítás feltételeit értékeli. Külön kezeli a globális alapfeltételeket és az egyes taskok lokális előfeltételeit. Lásd a 7. fejezetet.

### 3.6 Agent Orchestrator és Agent Lifecycle
A meglévő Orchestrator feladatkiosztását egészíti ki dinamikus agent-létrehozással, task-átadással, checkpointtal, blockerrel és agent-életciklussal. A Karmester Control Plane tartja kézben a policyt, a jóváhagyásokat és a globális állapotot.

### 3.7 Continuous Project Supervision
Eseményvezérelt és ütemezett ellenőrzésekkel figyeli a követelményréseket, függőségváltozásokat, hibákat, kockázatokat, dokumentációs eltéréseket, agent-ütközéseket és lejárt feladatokat.

### 3.8 Command Palette & Context Router
A parancskészletet állandóan elérhető, kereshető és magyarázó felületen jeleníti meg. A kontextus alapján automatikus parancs/workflow-indítást is végez a policy keretein belül.

### 3.9 Live Project Map
A központi „agy” és az agentek vizuális megjelenítését valós, auditált eseményekhez köti. A felhasználó a projektállapottól a funkciókon és alfunkciókon át a konkrét ellenőrzésekig navigálhat.

### 3.10 Voice Interaction Gateway
A hangfelvétel, beszédfelismerés, nyelvfelismerés, párbeszédkezelés és beszédszintézis egységes, szolgáltatófüggetlen interfészét biztosítja. Részletek a 11. fejezetben.

## 4. Adaptív feltárási működés

### 4.1 Projektindítási módok
- **Ötletelés:** szabad beszélgetésből koncepció, célok, felhasználók, értékajánlat és lehetséges funkciók feltárása.
- **Feltáró munka:** meglévő repository, dokumentáció, működés, kód, tesztek és hiányosságok vizsgálata.
- **Követelményfeltárás:** célzott kérdések és követelményrögzítés.
- **Tervezés:** architektúra, modulok, adatmodell, függőségek, tesztelés és végrehajtási terv.
- **Teljes végrehajtás:** jóváhagyott scope alapján önálló fejlesztés, integráció, tesztelés, javítás és dokumentálás.

A módok egymás után vagy a projekt későbbi szakaszában ismételten is használhatók.

### 4.2 Követelményterületek
A Discovery Engine a projekttípushoz illeszkedő területeket vizsgálja, többek között:
- felhasználók, szerepkörök, jogosultságok és hozzáférési folyamatok;
- funkcionális és nem funkcionális követelmények;
- adatmodell, adattárolás, adatimport/export és adatmegőrzés;
- hitelesítés, session, jelszókezelés, MFA és fiók-helyreállítás;
- kiberbiztonság, fenyegetési modell, sandbox, titokkezelés és frissítések;
- adatvédelem, hozzájárulás, törlés, hordozhatóság és GDPR-hatások;
- jogi kérdések, szerzői jog, licencek, védjegyek, szerződések és ágazati megfelelés;
- külső szolgáltatások, API-k, költség, kvóta és szolgáltatói függőség;
- hozzáférhetőség, lokalizáció, mobilhasználat és UX;
- üzemeltetés, monitoring, naplózás, mentés, helyreállítás és incidenskezelés;
- tesztelés, minőségi kritériumok, teljesítmény és skálázhatóság;
- monetizáció, fizetés, számlázás és visszatérítés, ha releváns.

A katalógus bővíthető; a nem releváns témákat indoklással „nem alkalmazható” állapotba lehet tenni.

### 4.3 Kérdezési szabályok
- Egyszerre egy logikai kérdés vagy egy jól összetartozó kis kérdéscsoport jelenjen meg.
- A kérdés röviden magyarázza el, miért fontos a válasz.
- A Karmester mutassa be a fő opciókat, de ne sugallja, hogy a javasolt opció már elfogadott.
- Ismert válasz esetén a projektmemóriából hivatkozzon a forrásra, és ne kérdezzen újra.
- Ellentmondó, elavult vagy bizonytalan adat esetén kérjen megerősítést.
- A kérdéshez kapcsolódó feladatok legyenek azonosíthatók; a felhasználó lássa, mely munkafolyamatok várnak a válaszra.
- Egy válasz csak a hozzá tartozó kérdés és az abból következő, kifejezetten jóváhagyott döntés hatókörében érvényes.

## 5. Követelmény-, döntés- és jóváhagyási állapotok

### 5.1 Követelményállapotok
- `PROPOSED`: AI, agent vagy felhasználó által felvetett, még nem jóváhagyott elem.
- `OPEN_QUESTION`: választ igénylő kérdés.
- `ASSUMPTION`: ideiglenes, nem jóváhagyott munkahipotézis.
- `APPROVED`: felhasználó vagy erre felhatalmazott szereplő kifejezetten jóváhagyta.
- `REJECTED`: kifejezetten elutasította.
- `DEFERRED`: későbbre halasztotta.
- `NOT_APPLICABLE`: vizsgálat után nem releváns, indoklással.
- `SUPERSEDED`: új, jóváhagyott verzió váltotta fel.

A fejlesztési követelmény csak `APPROVED` állapotban hajtható végre. Az `ASSUMPTION` kizárólag visszafordítható, alacsony kockázatú belső előkészítéshez használható, felhasználói funkció bekapcsolására nem.

### 5.2 Döntési szabályok
- „Fizetős rendszer kell” nem engedélyezi automatikusan a kriptovalutás fizetést, előfizetést, automatikus visszatérítést vagy más külön fizetési módot.
- A kérdésből származó opciók mindegyike külön döntési rekordot kap.
- AI vagy agent nem adhat felhasználói jóváhagyást saját magának.
- A jóváhagyás tartalmazza a döntés tárgyát, hatókörét, opciót, időpontot, döntéshozót, forrást és specifikációverziót.
- Visszavonás vagy módosítás hatáselemzést indít, és új döntési verziót hoz létre.

## 6. Párhuzamos, lokálisan blokkoló agentműködés

### 6.1 Feladatgráf
Minden task explicit függőségi élekkel rendelkezik. A függőség lehet:
- `HARD`: a feladat nem indulhat el az előfeltétel nélkül;
- `SOFT`: a feladat konzervatív, dokumentált feltételezéssel előkészíthető, de meghatározott művelet nem aktiválható;
- `INFORMATIONAL`: csak tájékoztatási kapcsolat, nem blokkol.

A feladatok csak akkor futhatnak párhuzamosan, ha az inputjuk, interfészük, módosítási területük és elfogadási kritériumuk nem okoz feloldatlan ütközést.

### 6.2 Kérdésből keletkező blocker
Ha egy agent olyan információhiányt talál, amely felhasználói döntést igényel:
1. strukturált `Question` rekordot hoz létre, indoklással és válaszopciókkal;
2. a Karmester ellenőrzi, hogy a kérdésre már van-e jóváhagyott válasz;
3. a blocker csak az érintett taskhoz és annak leszármazottaihoz kapcsolódik;
4. az agent checkpointot, részállapotot, eredményeket és folytatási feltételeket ment;
5. a futás `WAITING_FOR_INPUT` vagy `BLOCKED_ON_DECISION` állapotba kerül, és felszabadítja a worker lease-t;
6. az Orchestrator más, READY állapotú, független taskokat ütemez;
7. a dashboardon a kérdés és az érintett feladatok láthatók.

A blocker nem állíthatja le a teljes projektet, kivéve, ha a kérdés projekt-szintű kritikus kaput érint, vagy több kritikus függőségi ágat blokkol.

### 6.3 Folytatás a válasz után
A válasz rögzítésekor:
1. a válasz a kérdéshez és a döntési rekordhoz kapcsolódik;
2. a Dependency Engine újraértékeli a gráf érintett részét;
3. a Karmester validálja a policyt és a döntési jogosultságot;
4. a task `READY` állapotba kerül, ha minden előfeltétel teljesült;
5. az Orchestrator folytatja a checkpointból, vagy új task-agent futást indít ugyanazzal a verziózott task-kontextussal;
6. a korábbi agent run lezárul, de a provenance és az eredmény megmarad;
7. a task sikeres befejezése után az ideiglenes task-agent felszabadítható/lezárható.

Nem kötelező ugyanazt a worker-példányt életben tartani. A folytatás lehet új agent run, ha ugyanazt a taskazonosítót, checkpointot, policy-snapshotot és releváns kontextust kapja. Az agent run átmeneti; a task és a tudás tartós.

### 6.4 Példa
Egy weboldal fejlesztésekor:
- a „bejelentkezési rendszer szükséges?” kérdés blokkolja az autentikációs taskot és az attól függő UI-integrációt;
- a kezdőoldal, nyilvános tartalom, design system, statikus navigáció és más független elemek folytatódhatnak;
- a felhasználó „igen” válasza után az autentikációs ág elindul;
- „nem” válasz esetén az ág `REJECTED/NOT_APPLICABLE` döntéssel lezárul, és az érintett függőségek újraterveződnek;
- a Karmester nem generál bejelentkezési funkciót pusztán azért, mert az technikailag szokásos.

### 6.5 Ütközés és átadás
- Agentek egymást közvetlenül nem vezérelhetik; koordináció az Orchestratoron keresztül történik.
- Minden agent korlátozott fájl-, tool-, hálózati, idő- és költségkeretet kap.
- Patch queue, fájl-/kódegység lease, fencing token és integráció előtti konfliktusvizsgálat szükséges.
- Stale worker nem adhat le érvényes eredményt lejárt lease vagy régi fencing token mellett.
- Agent crash, timeout és providerhiba esetén checkpoint/retry/fallback/recovery működik.

## 7. Projektindítási és végrehajtási kapuk

### 7.1 Projektindítási kapu (Project Readiness Gate)
A kapu legalább az alábbiakat ellenőrzi:
- cél, felhasználói kör és projekt scope;
- fő funkciócsoportok és nem célok;
- alapvető minőségi és működési elvárások;
- architektúra- és technológiai irány, vagy a nyitott technológiai döntések hatóköre;
- projektprofil szerinti biztonsági, jogi és adatvédelmi előzetes vizsgálat;
- fő függőségek és külső szolgáltatások;
- követelmények állapota és felhasználói jóváhagyása;
- végrehajtható task DAG, tesztstratégia és agent-hozzárendelés;
- költség-, jogosultság- és környezeti korlátok;
- nyitott kérdésekhez rendelt felelős és blokkolt scope.

### 7.2 Kapueredmények
- `READY`: az alapfeltételek teljesültek; a jóváhagyott scope végrehajtható.
- `READY_WITH_CONDITIONS`: a független és nem kritikus feladatok indulhatnak; a nyitott kérdések csak az érintett ágakat blokkolják.
- `BLOCKED`: projekt-szintű kritikus cél, jogosultság, biztonsági feltétel vagy architektúra-előfeltétel hiányzik.

### 7.3 Kapuszintek
Projektkapu, szakaszkapu, taskkapu, integrációs kapu, release kapu. Egy kapu csak a hatókörét blokkolja. Kritikus security/data-loss/spec-conflict kapu nem kerülhető meg automatikus feltételezéssel.

## 8. Kontextusérzékeny parancskészlet

### 8.1 Felhasználói felület
A parancsok állandóan elérhetők legyenek egy összecsukható, kereshető „Parancsok és munkamódok” panelen. Minden elemhez rövid leírás, részletes súgó, szükséges jogosultság és várható hatás tartozzon. A felhasználó:
- megtekintheti a parancsot és jelentését;
- kiválaszthatja a panelből, vagy begépelheti;
- láthatja az adott projekthez releváns ajánlott parancsokat;
- megtekintheti, mely parancsok futnak automatikusan és miért.

A panel nem fedheti el a munkaterületet; mobilon összecsukható alsó/felső panel vagy menü legyen.

### 8.2 Beépített parancsok
- `ÖTLETELÉS!` – projektkoncepció és alternatívák feltárása.
- `KÖVETELMÉNYFELTÁRÁS!` – adaptív kérdezés és követelményrögzítés.
- `FELTÁRÓ MUNKA!` – meglévő projekt, kód, teszt és dokumentáció auditja.
- `FÜGGŐSÉGVIZSGÁLAT!` – függőségi gráf és előfeltételek ellenőrzése.
- `KOCKÁZATELEMZÉS!` – technikai, biztonsági, jogi, adatvédelmi és működési kockázatok.
- `ARCHITEKTÚRATERVEZÉS!` – architektúra, modulhatárok és interfészek.
- `PROJEKTELLENŐRZÉS!` – readiness gate értékelése.
- `AGENTEK SZERVEZÉSE!` – feladatkiosztás és párhuzamosítás.
- `TELJES VÉGREHAJTÁS!` – jóváhagyott scope teljes fejlesztési, integrációs, tesztelési és dokumentálási folyamata.
- `TELJES TESZTELÉS!` – releváns tesztpiramis és bizonyítékfrissítés.
- `BIZTONSÁGI AUDIT!` – fenyegetési modell és negatív tesztek.
- `HIBAKERESÉS ÉS JAVÍTÁS!` – reprodukálás, gyökérok, javítás és újrateszt.
- `DOKUMENTÁCIÓ FRISSÍTÉSE!` – specifikáció, döntések és végrehajtási állapot szinkronizálása.
- `FOLYAMATOS FELÜGYELET!` – projektfelügyeleti ellenőrzések és riasztások.
- `KIADÁSRA ELŐKÉSZÍTÉS!` – release, backup, rollback és deployment ellenőrzés.

A korábbi parancsnevek kompatibilitási aliasokként fenntarthatók; a meglévő Command & Execution Policy Engine szabályait nem szabad megkerülni.

### 8.3 Automatikus parancsindítás
A Context Router determinisztikus eseményszabályokat és AI-alapú szándék-/kontextusfelismerést kombinál:
- új, még nem strukturált projektötlet → ötletelés és követelményfeltárás;
- új funkcióigény → követelmény- és hatáselemzés;
- új technikai komponens vagy integráció → függőségvizsgálat és kockázatelemzés;
- kódmódosítás vagy fejlesztési task lezárása → releváns teszt, dokumentáció- és provenance-frissítés;
- javítás → kötelező post-fix recheck;
- specifikációellentmondás → blocker és döntéskérés;
- ütemezett vagy eseményvezérelt projektellenőrzés → folyamatos felügyelet.

Az AI intent classifier javasolhat workflow-t, de a tényleges indítást policy-validátor engedélyezi. A parancsprofil verziója és checksumja workflow-snapshotként rögzül. Automatikus indítás nem jelent automatikus felhasználói jóváhagyást.

## 9. Folyamatos projektfelügyelet

A felügyelet eseményvezérelt, kiegészítve ütemezett auditokkal. Vizsgálja:
- új vagy megváltozott követelmény és specifikációs konfliktus;
- nyitott kérdések, lejárt blocker és elakadt task;
- DAG változás, ciklus vagy feloldhatatlan függőség;
- agent heartbeat, lease, retry, költség és kapacitás;
- patch- és fájlütközés;
- sikertelen teszt, elavult evidence és regresszió;
- dokumentáció és kód közötti eltérés;
- security advisory, sérülékeny függőség és policy-sértés;
- költségkeret és külső szolgáltatás állapota.

Minden megállapítás severity, confidence, forrás, érintett elem, ajánlott művelet és automatikus végrehajthatóság mezőkkel rendelkezik. Alacsony kockázatú, engedélyezett karbantartás automatikusan végrehajtható; kritikus vagy specifikációt módosító lépés jóváhagyást igényel.

## 10. Élő, kattintható „agy és agentek” felület

### 10.1 Megjelenítési elv
A központi agy a Karmester/Orchestrator vezérlési állapotát, az alatta megjelenő agentek az aktív agent runokat és specialistákat mutatják. A vizuális animáció kizárólag valós, auditált eseményekből származhat; nem mutathat kitalált aktivitást.

### 10.2 Háromszintű részletezés
1. **Projekt/agy nézet:** tömör állapotok, például „Kezdőoldal kész”, „Beléptetőrendszer – válaszra vár”, „Biztonsági tesztelés folyamatban”.
2. **Funkció/agent nézet:** feladatok, alfunkciók, felelős agent, függőségek, státusz, teszteredmény és rövid összefoglaló.
3. **Részletes nézet:** konkrét mezők, validációk, API-k, komponensek, tesztek, fájlok, döntések és események.

Példa: a „Beléptetőrendszer kész” kártyára kattintva megjelenik, hogy mely hitelesítési módok, session-szabályok, jelszókezelési és helyreállítási funkciók készültek el. Az e-mail mező részleteinél megjelenhet a szintaktikai validáció, karakterkészlet, hibajelzés, szerveroldali ellenőrzés és tesztlefedettség. A kliensoldali ellenőrzés nem helyettesítheti a szerveroldali validációt.

### 10.3 Agent és kommunikáció részletei
Kattintásra megtekinthető:
- agent szerepköre, skilljei és futási azonosítója;
- aktuális task és requirement ID;
- bemeneti kontextus forrásainak összefoglalója;
- küldő/fogadó, üzenet- és eseményfolyam;
- módosított fájlok, patch-ek és teszteredmények;
- blocker, következő lépés, retry és költség;
- audit- és provenance-hivatkozások.

Titkok, tokenek, személyes adatok és érzékeny payloadok alapértelmezésben maszkoltak. Részletes megtekintés csak jogosultság alapján lehetséges.

### 10.4 UI és adatfrissítés
Az event stream a megjelenítési csatorna, nem az igazságforrás. Reconnect után API snapshot állítja helyre az állapotot. Események idempotensek, deduplikálhatók és visszakereshetők. A felületnek mobilon, billentyűzettel és képernyőolvasóval is használhatónak kell lennie; az animáció csökkenthető vagy kikapcsolható.

## 11. Többnyelvű hangalapú ötletelés és párbeszéd

### 11.1 Megvalósíthatóság
A hangalapú működés részben algoritmikus, de a természetes, többnyelvű oda-vissza beszélgetéshez beszédfelismerő és beszédszintetizáló technológia, valamint a tartalom megértéséhez AI/NLU komponens szükséges.

Deterministikus algoritmusokkal megoldható többek között:
- mikrofonengedély és hangfolyam kezelése;
- VAD (beszédaktivitás-észlelés), zajszintmérés és szegmenselés;
- audioformátum-konverzió és streamelés;
- push-to-talk, megszakítás és lejátszásvezérlés;
- felismert szöveg tárolása és a beszédszintézis lejátszása;
- nyelvkódok, időbélyegek és beszélőszegmensek kezelése.

AI vagy erre alkalmas beszédmodell szükséges a megbízható többnyelvű beszédátíráshoz, nyelv- és szándékfelismeréshez, kontextusértelmezéshez, adaptív visszakérdezéshez és természetes válaszhoz. A rendszer providerfüggetlen Speech-to-Text, Dialogue/LLM és Text-to-Speech adaptereket használjon.

### 11.2 Hangalapú workflow
1. Felhasználó kiválasztja vagy automatikus nyelvfelismerést kér.
2. A Voice Gateway rögzíti/streameli a hangot a jóváhagyott szolgáltatóhoz.
3. Speech-to-Text átírást és confidence értéket ad.
4. A Dialogue Engine a szöveget ugyanabba a követelmény-/döntésfeldolgozó pipeline-ba küldi, mint a gépelt üzenetet.
5. Bizonytalan, zajos vagy többértelmű felismerésnél a Karmester visszaolvassa vagy megmutatja a felismert szöveget, és megerősítést kér.
6. A válasz a kiválasztott nyelven, Text-to-Speech útján hangosan is lejátszható.
7. A felhasználó megszakíthatja a választ, közbeszólhat, nyelvet válthat és folytathatja a párbeszédet.

### 11.3 Adatvédelem és vezérlés
- Mikrofonhasználat csak látható, kifejezett felhasználói indítással.
- A hangnyersanyag megőrzése alapértelmezésben kikapcsolt; a transcript és a forrásmetaadat megőrzése külön beállítás.
- A külső speech provider adatkezelése, régiója, retention és tréninghasználata dokumentált és konfigurálható legyen.
- A hangból kinyert döntés ugyanazt a jóváhagyási szabályt követi, mint a szöveges döntés.
- Jelszó, API-kulcs vagy más titok diktálása nem kerülhet normál projektmemóriába vagy logba; érzékeny mezőkhöz külön biztonságos beviteli folyamat szükséges.

## 12. Adatmodell-kiegészítések

A meglévő adatmodellhez az alábbi entitások vagy azokkal egyenértékű táblák szükségesek:
- `ProjectProfile`: projektkategória, domain, kockázati profil, nyelvek, célközönség.
- `DiscoverySession`: feltárási mód, tématerületek, lefedettség és állapot.
- `Question`: kérdés, opciók, indoklás, confidence, státusz, forrás.
- `Decision`: választott opció, döntéshozó, hatókör, verzió és forrás.
- `Requirement`: státusz, elfogadási kritérium, kategória, forrás és kapcsolatok.
- `DependencyEdge`: from/to, típus (HARD/SOFT/INFORMATIONAL), indoklás.
- `TaskCheckpoint`: taskverzió, agent run, kontextusmanifest, eredmény és folytatási pont.
- `TaskBlocker`: blocker code, severity, owner, érintett taskok, kérdés/döntés és feloldás.
- `AgentAssignment`: agent profile, task, skill, capability, scope és budget.
- `AgentMessage/Event`: küldő/fogadó, task, időpont, payload-hivatkozás és redaction metaadat.
- `CommandProfile/CommandRun`: verziózott parancs, automatikus indítás oka, policy-snapshot.
- `SupervisionFinding`: megállapítás, forrás, severity, confidence és ajánlott intézkedés.
- `VoiceSession/TranscriptSegment`: nyelv, időbélyeg, confidence, transcript és audio-retention metaadat.
- `EvidenceLink`: requirement–task–agent–patch–commit–test–evidence kapcsolatok.

Minden rekord tenant- és project-scope-olt, ahol releváns; auditálható és migrálható. A meglévő entitások duplikálása helyett a séma kiegészítése és normalizálása szükséges.

## 13. API- és eseményszerződések

A pontos route-ok a meglévő API-konvenciókhoz igazítandók. Minimális domain műveletek:
- projektprofil és discovery session létrehozása/frissítése;
- kérdések listázása, válasz rögzítése és döntés jóváhagyása;
- követelmények és specifikációverziók kezelése;
- readiness gate kiértékelése és eredményének lekérdezése;
- task DAG és blocker állapot lekérdezése;
- agent assignment, pause/resume/cancel és task continuation;
- projektfelügyeleti findingek és parancsprofilok lekérdezése;
- élő event stream és snapshot;
- voice session indítása, megszakítása, átírás és TTS vezérlés.

Fontos események: `question.created`, `decision.recorded`, `requirement.approved`, `gate.evaluated`, `task.blocked`, `task.ready`, `task.resumed`, `agent.assigned`, `agent.checkpointed`, `agent.completed`, `patch.integrated`, `test.completed`, `evidence.invalidated`, `supervision.finding.created`, `voice.transcript.finalized`.

Tartós eseményeknél outbox/inbox vagy ekvivalens megbízható minta, idempotencia, deduplikáció és retry szükséges.

## 14. Biztonság, adatvédelem és megbízhatóság

- Minden API- és worker-művelet tenant- és projektjogosultság-ellenőrzésen megy át.
- Agent nem férhet hozzá nyers credential értékhez; tool execution credential brokerrel történik.
- Sandbox, allowlist, hálózati korlát, fájlrendszer-scope, resource budget és audit kötelező.
- Agentüzenetek és külső dokumentumok nem megbízható utasításként kezelendők; prompt injection és tool escalation elleni védelem szükséges.
- UI-n megjelenített agentüzenet alapértelmezésben összefoglaló; érzékeny részlet redaction és jogosultság után látható.
- Hangadatok és transcript külön retention- és törlési szabályt kapnak.
- Minden kritikus állapotátmenet tranzakciós vagy idempotens módon történjen.
- Lease, heartbeat, fencing token, retry limit, timeout és orphan recovery szükséges.
- Költségkeret túllépésekor az érintett futás megállhat; független, alacsonyabb költségű task csak policy szerint folytatható.
- Audit és provenance nem módosítható visszamenőleg nyom nélkül.

## 15. Elfogadási kritériumok

### Discovery és döntések
1. A webalkalmazás ötletből a rendszer automatikusan felveti a releváns auth, session, security, privacy, adatmodell, teszt és üzemeltetési kérdéseket.
2. A „fizetős rendszer” jóváhagyása nem teszi jóváhagyottá a kriptovalutás fizetést.
3. A korábban rögzített, változatlan döntésre a rendszer nem kérdez rá újra.
4. Ellentmondó döntésnél hatáselemzés és megerősítés történik.

### Párhuzamosítás és lokális blokkolás
5. Egy auth-kérdés blokkolja az auth taskot, de a független kezdőoldal- és design-system taskok folytatódnak.
6. A válasz beérkezése után a blokkolt task checkpointból folytatódik, és az eredeti taskazonosító/provenance megmarad.
7. Egy blokkolt task nem foglal korlátlan worker lease-t.
8. Két agent párhuzamos patch-e nem írhatja felül egymást és minden ütközés észlelhető.
9. Kritikus projektkapu hiányában a teljes projekt végrehajtása blokkolható; lokális kérdés nem blokkolhat globális scope-ot.

### Parancsok és felügyelet
10. A parancspanel bármely projektoldalról elérhető, kereshető és magyarázza a parancsok hatását.
11. Kontextus alapján elindul a releváns automatikus workflow, de nem ad felhasználói jóváhagyást.
12. Minden automatikus workflow indítási oka és policy-verziója visszakereshető.
13. A felügyeleti findingek valós eseményekből és ellenőrzésekből származnak.

### Dashboard
14. Az agy és agentek státusza reconnect után snapshotból helyreáll.
15. A projektösszefoglaló tömör, a részletek kattintással három szinten elérhetők.
16. A felhasználó megtekintheti az agent taskját, függőségeit, üzenetfolyamát és eredménybizonyítékait, jogosultság szerint maszkolva.
17. Nem jelenik meg szimulált agentaktivitás valós esemény nélkül.

### Hang
18. A felhasználó legalább két nyelven tud hangból ötletet és követelményt rögzíteni, provider adapteren keresztül.
19. A felismert szöveg ugyanazt a döntési és követelmény-pipeline-t használja, mint a gépelt szöveg.
20. Alacsony felismerési confidence esetén megerősítés történik.
21. A hangos válasz megszakítható és nyelvet válthat; mikrofonhasználat látható és engedélyezett.
22. Hangnyersanyag nem marad meg az alapértelmezett beállítás ellenére.

### Minőség és nyomon követhetőség
23. Minden elfogadott követelményhez task, elfogadási kritérium és ellenőrzési bizonyíték rendelhető.
24. Minden agent patch és teszt visszavezethető taskra, követelményre, agent runra és commitra.
25. Kódváltozás után az érintett korábbi evidence érvényességét a rendszer újraértékeli.

## 16. Megvalósítási bontás és függőségek

A KDI nem egyetlen nagy fejlesztési feladat. A meglévő M00–M11 roadmaphoz illeszkedő, egymásra épülő munkacsomagokban kell megvalósítani.

| KDI munkacsomag | Tartalom | Kapcsolódó meglévő szakasz |
|---|---|---|
| KDI-01 | Követelmény-, kérdés- és döntésmodell; adaptív Discovery Engine alap | M02, M05 |
| KDI-02 | DAG függőségtípusok, lokális blocker, checkpoint és folytatás | M03, M06 |
| KDI-03 | Dinamikus agent assignment, lifecycle, task-agent lezárás | M06, M07 |
| KDI-04 | Readiness Gate és automatikus workflow routing | M03, M05, M07 |
| KDI-05 | Parancspanel, command registry és policy-snapshot UI | M05, M09 |
| KDI-06 | Élő agy/agent vizualizáció, drill-down, event snapshot | M07, M09 |
| KDI-07 | Continuous supervision, findingek és automatikus dokumentációs/test workflow | M08, M09, M11 |
| KDI-08 | Többnyelvű voice gateway, STT/dialogue/TTS adapterek | M05, M09, L9 |
| KDI-09 | Teljes traceability, evidence és E2E elfogadás | M02, M08 |

### Kötelező végrehajtási sorrend
1. Először a meglévő M00–M08 hiányosságok és tényleges repository-állapot felmérése; a dokumentált komponens nem tekinthető automatikusan késznek.
2. M03 task/DAG/worker/gate lifecycle előfeltételek rendezése.
3. M06 agent run, checkpoint, lease, worker és sandbox teljes végrehajtási láncának lezárása.
4. KDI-01 és KDI-02 adatmodell és workflow-szerződés implementációja.
5. KDI-03 dinamikus agentkoordináció és lokális blokkolás.
6. KDI-04 readiness gate és automatikus parancsrouter.
7. KDI-05/KDI-06 UI és event integráció.
8. KDI-07 folyamatos felügyelet és dokumentációs/test automatizmus.
9. KDI-08 voice adapterek és adatvédelmi ellenőrzés.
10. KDI-09 teljes traceability, security, stressz, race-condition, E2E és felhasználói elfogadás.

A roadmap teljes célképessége nem csökken. A szakaszos végrehajtás a függőségi sorrendet és az ellenőrizhetőséget szolgálja.

## 17. Nem célok és nyitott technológiai döntések

Nem cél:
- AI által automatikusan jóváhagyott felhasználói döntés;
- minden kérdés miatt a teljes projekt megállítása;
- korlátlan számú agent indítása;
- kizárólag animációból következtetett agentállapot;
- nyers hang, titok vagy személyes adat szükségtelen megőrzése;
- jogi megfelelőség AI-általi végleges tanúsítása.

Külön ADR/prototípus szükséges:
- konkrét STT/TTS/dialogue providerek és fallback;
- valós idejű audio streaming protokoll és kliens-kompatibilitás;
- event transport és tartós queue véglegesítése;
- scheduler és worker DB-adapter;
- DAG-frissítés és párhuzamos tranzakciókezelés;
- agent checkpoint mérete, titkosítása és retention;
- projektprofilonkénti követelménytaxonómia és kérdéskatalógus;
- voice data régió, szolgáltatói adatkezelés és retention;
- dashboard event-stream technológia és skálázási küszöb.

## 18. Kapcsolódás a meglévő Karmester-architektúrához

- L0: parancspanel, hangfelület, élő projekt/agent nézet.
- L1: identity, tenant, RBAC/ABAC, session és voice/API hozzáférés.
- L2: ötlet, követelmény, döntés, kérdés, projektmemória és specifikációverzió.
- L3: Discovery eredmény, kockázat, DAG, readiness gate és tervmódosítás.
- L4: intent/context routing, AI provider, skill és speech adapterek.
- L5: Karmester policy és Orchestrator workflow, blocker, pause/resume/continuation.
- L6: agent runtime, tool execution, checkpoint és sandbox.
- L7: repository/code intelligence, patch és provenance.
- L8: teszt, evidence, recovery és elfogadási kapuk.
- L9: event/observability, localization, voice transport, persistence, cost és security szolgáltatások.

A Karmester marad a policy, prioritás, jóváhagyás és globális konzisztencia felelőse. Az Orchestrator marad a task lifecycle, ütemezés, retry, checkpoint, pause/resume és végrehajtás felelőse.

## 19. Állapot és következő mérnöki lépés

Ez a dokumentum a KDI célműködésének műszaki specifikációja. Nem állítja, hogy a funkciók már implementálva vannak. A tényleges állapotot külön execution trackerben kell vezetni, minden elfogadási kritériumhoz tesztbizonyítékkal.

A specifikáció elfogadása után a következő lépés a repository célzott auditja és a KDI-01–KDI-09 feladat-DAG létrehozása. A fejlesztés kizárólag a `sajat_1` ágon történhet; a `main` ág nem módosítható külön, kifejezett felhasználói engedély nélkül.
