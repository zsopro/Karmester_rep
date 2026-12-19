# Karmester – fő workflow-k és adatáramlás

## 1. Projekt létrehozása és inicializálása
1. Felhasználó létrehozza vagy importálja a projektet.
2. Identity/tenant/policy ellenőrzés történik.
3. Project Intelligence létrehozza a projektazonosítót és az alapmemóriát.
4. Repository Gateway felméri a repo/branch/fájlstruktúrát az engedélyezett scope-ban.
5. Code Intelligence indexet készít, az eredmény bizonytalanságait jelöli.
6. Planning réteg tervet és nyitott kérdéseket állít elő.
7. A felhasználó jóváhagyja a specifikációt és a fejlesztési tartományt.

## 2. Beszélgetésfeldolgozás
1. Forrás rögzítése eredeti azonosítóval és időbélyeggel.
2. Kinyerés: ötlet, döntés, követelmény, hiba, kérdés, feladat.
3. Projekt- és modulhozzárendelés bizonyossági pontszámmal.
4. Ütközésvizsgálat a meglévő specifikációval.
5. Bizonytalan vagy ellentmondó adat felhasználói megerősítést kér.
6. Jóváhagyott elemek bekerülnek a projektmemóriába; a forrás megmarad.

Új téma esetén a rendszer ajánlhat új beszélgetést, parkolást vagy helyben folytatást. Az eredeti történeti beszélgetés nem törlődik.

## 3. Fejlesztési workflow
1. A felhasználó folytonos, függőségileg érvényes szakasztartományt választ.
2. Planning ellenőrzi a DAG-ot, a kapukat, a kockázatot és az erőforrásokat.
3. Karmester policy-ellenőrzést és jóváhagyást végez.
4. Orchestrator végrehajtható taskokra bontja a tartományt.
5. Agentek feladatot, skillt, kontextust és korlátozott eszközjogot kapnak.
6. Agentek patch-et és strukturált eredménycsomagot adnak.
7. Change Coordination ütközést vizsgál és integrál.
8. SelfTest és minőségellenőrzés fut.
9. Bizonyíték és végrehajtási állapot frissül.
10. Kritikus hiba esetén retry, rollback vagy emberi beavatkozás következik.

## 4. Automatikus javítási workflow
Reprodukálás → hibakategorizálás → determinisztikus vagy AI-alapú javítás → diff/policy ellenőrzés → javítás utáni teljes releváns újraellenőrzés → eredeti hibateszt → kapcsolódó/regressziós teszt → komment/dokumentáció ellenőrzés → kiértékelés és naplózás → elfogadás vagy rollback/escalation.

**Javítás utáni újraellenőrzés és naplózás minden esetben kötelező.**

## 5. Tervmódosítás
1. Felhasználói változtatási kérés rögzítése.
2. Érintett követelmények, taskok, fájlok, modulok, tesztek, közös komponensek, költség és idő feltárása.
3. Hatáselemzés bemutatása.
4. Jóváhagyás után új tervverzió készül.
5. Csak az érintett taskok és függőségek kerülnek újratervezésre; igazolt, változatlan részek megmaradnak.

## 6. Eseménykezelés
Tartós eseményeknél outbox/inbox vagy ekvivalens megbízható minta, idempotencia és deduplikáció szükséges. A dashboard event stream csak megjelenítési csatorna: reconnect után snapshot/API olvasás állítja helyre a hiteles állapotot.