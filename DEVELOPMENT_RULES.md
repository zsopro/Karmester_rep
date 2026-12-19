# Karmester – fejlesztési szabályzat

## 1. Kódminőség
Mérce: **minimális szükséges kód, maximális érthetőség és ellenőrizhetőség**.

- Kerüljük a duplikációt, de ne hozzunk létre túlzottan általános absztrakciókat.
- Egy modulnak egyértelmű felelőssége és dokumentált interfésze legyen.
- A rétegek közötti függőségek csak a kijelölt irányban haladhatnak.
- A hibakezelés legyen explicit; hibát nem nyelünk el csendben.
- A konfiguráció ne legyen szétszórt vagy hardcode-olt.
- Titok, token és személyes adat nem kerülhet forráskódba vagy normál logba.

## 2. Kommentelés
A kommentek célja, hogy egy másik fejlesztő kézi módosításkor megértse:
- mire szolgál a kódrész;
- miért így működik;
- milyen bemeneti/kimeneti szerződést vár;
- milyen invariánsokat és üzleti szabályokat tart fenn;
- milyen mellékhatása, korlátja vagy biztonsági következménye van;
- hol és hogyan bővíthető biztonságosan.

A komment legyen naprakész a kóddal. A triviális műveleteket nem kell kommentálni; a nem nyilvánvaló döntéseket igen.

## 3. Módosítási folyamat
1. Követelmény és task azonosítása.
2. Érintett modulok, fájlok és függőségek feltárása.
3. Patch készítése.
4. Diff és policy ellenőrzés.
5. Célzott tesztek futtatása.
6. Kapcsolódó regressziós ellenőrzés.
7. Kommentek és dokumentáció ellenőrzése.
8. Eredmény, commit és bizonyíték naplózása.

## 4. Automatikus javítás
Minden automatikus javítás után – determinisztikus vagy AI-alapú – kötelező a javítás utáni újraellenőrzés, értékelés és naplózás. A javítás önmagában soha nem bizonyítja a hiba megszűnését.

## 5. Tesztelés
- Minden üzleti logikához unit teszt.
- Modulhatárokhoz contract/integration teszt.
- Jogosultság- és tenant-határokhoz negatív teszt.
- Hibajavításhoz reprodukciós teszt és regresszió.
- A teszt eredménye konkrét commithez és konfigurációhoz kötött.

## 6. Dokumentáció
- A publikus modulinterfészek és konfigurációs lehetőségek dokumentáltak.
- Az architekturális döntés ADR-ben szerepel.
- A végrehajtási állapot csak ténylegesen ellenőrzött munkát tükröz.
- A specifikációt AI/agent nem módosíthatja önállóan.

## 7. Git
A fejlesztés kizárólag a `sajat_1` ágon történik. A `main` ágra felhasználói engedély nélkül semmilyen írási művelet nem végezhető. Részletek: `BRANCH_POLICY.md`.