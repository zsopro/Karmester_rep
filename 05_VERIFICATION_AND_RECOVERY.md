# Karmester – SelfTest, minőségellenőrzés és helyreállítás

## Ellenőrzési piramis
A projekt technológiájához illesztett adapterek:
1. fájl- és szintaxisellenőrzés;
2. statikus elemzés, lint és típusellenőrzés;
3. unit teszt;
4. API/contract és integrációs teszt;
5. build és csomagolás;
6. regressziós teszt;
7. biztonsági és jogosultsági ellenőrzés;
8. szükség esetén teljesítmény- és terhelési teszt.

## Test Coverage Matrix
Minden követelményhez legalább egy elfogadási kritérium és ellenőrzési mód tartozik. A mátrix mutatja a lefedettséget, bizonyítékot, hiányt és utolsó érvényes commitot.

## Automatikus javítás
Minden javítás után kötelező:
- eredeti hiba reprodukálása;
- patch és diff/policy ellenőrzés;
- javítás utáni syntax/lint/type/build ellenőrzés;
- eredeti hibateszt újrafuttatása;
- kapcsolódó és regressziós tesztek;
- kommentek és dokumentáció naprakészségének ellenőrzése;
- eredmény kiértékelése és naplózása;
- elfogadás vagy rollback/escalation.

Ez a kötelezettség determinisztikus és AI-alapú javításra egyaránt érvényes.

## Státusz és emberi kapuk
- `IMPLEMENTED`: változás elkészült.
- `TECHNICALLY_VERIFIED`: a technikai bizonyíték megfelelő.
- `USER_VALIDATION_REQUIRED`: emberi teszt kell.
- `ACCEPTED`: minden szükséges feltétel teljesült.

Három tesztmegállás:
- információs: folytatható;
- ajánlott felhasználói teszt: figyelmeztetéssel folytatható;
- kritikus kötelező teszt: blokkolja a függő szakaszt.

A felhasználói teszteket lehetőség szerint összesített csomagban kérjük. A kritikus kapu nem kerülhető meg.

## Recovery
- idempotens újrapróbálkozás;
- checkpoint és folytatás;
- patch/commit visszavonás;
- adatbázis-migráció rollback vagy kompenzáló migráció;
- agent crash és lejárt lease kezelése;
- sikertelen recovery esetén emberi beavatkozás.

Minden helyreállítási művelet auditált és verzióhoz kötött.