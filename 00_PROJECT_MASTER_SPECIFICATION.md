# Karmester – Project Master Specification

**Dokumentumverzió:** 0.3.0-draft  
**Projektállapot:** DEVELOPMENT_INITIATED  
**Repository:** zsopro/Karmester_rep  
**Aktív ág:** sajat_1  
**Nyelv:** magyar

## 1. Termékcél

A Karmester több projektet kezelő, AI-modellfüggetlen, fejlesztésirányító és fejlesztés-végrehajtó platform. Célja, hogy a felhasználó projektjeinek teljes életciklusát – ötlet, követelmény, specifikáció, tervezés, kód, teszt, kiadás és karbantartás – egységes, auditálható rendszerben koordinálja.

A végső cél egy többfelhasználós, előfizetéses SaaS-platform. A fejlesztés során nem készítünk szándékosan korlátozott terméket: a teljes képességkészletet tervezzük és valósítjuk meg függőségi sorrendben, fokozatosan aktiválható, működő szakaszokban.

## 2. Alapelvek

1. **Teljes cél, szakaszos megvalósítás:** a végső képességlista nem szűkül MVP-kényszer miatt.
2. **Minimális szükséges kód, maximális érthetőség és ellenőrizhetőség.**
3. **Precíz, naprakész kommentelés:** a kommentek a célokat, döntési okokat, invariánsokat, szerződéseket, mellékhatásokat, korlátokat és bővítési pontokat magyarázzák. Nem szükséges minden triviális sort kommentelni.
4. **Bizonyíték-alapú állapot:** AI-javaslat önmagában nem igazolja a feladat vagy követelmény teljesülését.
5. **Minden automatikus javítás után kötelező az újraellenőrzés, értékelés és naplózás**, függetlenül attól, hogy a javítás determinisztikus vagy AI-alapú volt.
6. **Központi, újrafelhasználható modulok:** projektenkénti indokolatlan kódmásolatok helyett közös, verziózott komponensek.
7. **Biztonság és adatizoláció alapértelmezett:** tenant-határok, jogosultság, sandbox és titokkezelés nem későbbi toldás.
8. **Emberi kontroll:** a kritikus vagy visszafordíthatatlan műveletek policy szerint jóváhagyást igényelnek.
9. **Teljes nyomon követhetőség:** követelmény → feladat → agent → fájl/kódegység → commit → teszt → bizonyíték.
10. **Modellfüggetlenség:** a Karmester nem kötődhet egyetlen AI-szolgáltatóhoz.

## 3. Fő képességterületek

- Több projekt, GitHub repository, branch és munkamenet kezelése.
- Beszélgetésekből ötletek, döntések, követelmények, hibák és feladatok kinyerése.
- Projektmemória, specifikációverziózás és végrehajtási állapot.
- Témaváltás/fókuszvesztés felismerése; új beszélgetés, parkolás vagy folytatás felajánlása.
- Szakaszok, feladatok, függőségi DAG, prioritás, becslés és jóváhagyási kapuk.
- AI provider/model routing, skillkönyvtár és kontextusoptimalizálás.
- Állandó specialisták és dinamikus task-agentek.
- Adaptív párhuzamos fejlesztés, fájl lease, patch queue, konfliktusvizsgálat és integráció.
- GitHub- és repository-műveletek policy-alapú végrehajtása.
- AST/szimbólum/fájl/funkció szintű Code Intelligence és Code Provenance.
- Determinisztikus SelfTest, regresszió, automatikus javítás és kötelező post-fix recheck.
- Élő agent dashboard, audit, token- és költségfigyelés.
- Biztonságos credential broker/vault.
- Többfelhasználós SaaS, csomagok, kvóták, billing, export és adatmegőrzés.
- Folyamatos minőség-, kockázat- és követelményrés-elemzés.

## 4. Specifikáció és végrehajtási állapot

- Ez a dokumentum a termék követelményeinek elsődleges, verziózott specifikációja.
- AI/agent nem írhatja át a felhasználó által jóváhagyott követelményeket.
- Változtatás csak hatáselemzéssel, új specifikációverzióval és jóváhagyással történhet.
- A tényleges megvalósulást a `PROJECT_EXECUTION_STATE.md` követi.
- A géppel feldolgozható igazságforrás strukturált adatmodell lesz; a Markdown dokumentumok emberileg olvasható projektnaplók és specifikációk.

## 5. Minőségi és elfogadási modell

Minden követelményhez egyedi azonosító és ellenőrizhető elfogadási kritérium tartozik. Státuszok:

- `IMPLEMENTED` – a kód vagy konfiguráció elkészült.
- `TECHNICALLY_VERIFIED` – automatizált vagy dokumentált technikai ellenőrzés igazolta.
- `USER_VALIDATION_REQUIRED` – emberi teszt szükséges.
- `ACCEPTED` – a kritériumok és a szükséges bizonyítékok teljesültek.

Ha nincs szükség emberi tesztre, a követelmény automatikusan elfogadható, amint a meghatározott technikai kritériumok és bizonyítékok teljesülnek. Ha emberi teszt szükséges, ezt a fejlesztés során jelölni kell; lehetőség szerint összesített tesztcsomagban vizsgáljuk.

Minden teszt konkrét commithez és buildhez kötött. Kódváltozás esetén a korábbi bizonyíték érvényességét felül kell vizsgálni.

## 6. Fejlesztési szakaszok

A részletes sorrendet a `10_IMPLEMENTATION_ROADMAP.md` rögzíti. A tíz logikai réteg az architektúra határmodellje, nem merev fejlesztési sorrend. A megvalósítás M00-tól indul, a függőségek alapján.

## 7. Repository- és ágpolitika

- Repository: `zsopro/Karmester_rep`.
- Aktív fejlesztési ág: `sajat_1`.
- A `main` ág felhasználói kifejezett engedély nélkül nem módosítható.
- Nem készül commit, merge, PR-merge, force push vagy ref-módosítás a `main` ágra.
- Minden Karmester-fejlesztési commit a `sajat_1` ágra kerül.
- A fejlesztési eszközökben is ellenőrizni kell a célágat; nem elég a szándékos szabály.
- A main későbbi frissítése vagy összeolvasztása külön, explicit felhasználói döntés.

## 8. Nyitott, később célzottan eldöntendő kérdések

A nyitott kérdés nem akadályozhatja a tőle független fejlesztést. Az érintett komponens megkezdése előtt ADR-ben vagy specifikációban kell dönteni:
- végleges backend/frontend/worker stack;
- adatbázis, eseményközvetítés és job queue;
- GitHub App jogosultsági részletek;
- helyi runtime és szerveroldali sandbox támogatási sorrendje;
- modell- és provider-költségkeretek;
- adatmegőrzés, export, törlés, RPO/RTO;
- külső SaaS billing és számlázási integráció;
- kritikus műveletek jóváhagyási mátrixa.

## 9. Jóváhagyási megjegyzés

Ez a 0.3.0-draft a korábban egyeztetett követelmények és a 0.2.0 architektúra baseline repositoryba emelt változata. A dokumentum nem állítja, hogy a teljes rendszer vagy minden technológiai döntés már megvalósult vagy véglegesen eldőlt.