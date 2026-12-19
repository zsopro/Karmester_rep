# Karmester – Git branch policy

## Kötelező repository-szabály

- Repository: `zsopro/Karmester_rep`
- Aktív fejlesztési ág: `sajat_1`
- `main`: felhasználói kifejezett engedély nélkül nem módosítható.

## Tiltott műveletek a main ágon
A felhasználó külön engedélye nélkül tilos:
- commitot létrehozni a `main` ágra;
- fájlt létrehozni, módosítani vagy törölni a `main` ágon;
- merge vagy squash merge műveletet végezni a `main` ágra;
- pull requestet úgy létrehozni, hogy a célág `main` legyen;
- force push, ref update vagy branch reset műveletet végezni a `main` ágon;
- a repository alapértelmezett ágát átállítani.

## Kötelező írás előtti ellenőrzés
Minden repository-írás előtt:
1. azonosítani kell a repository teljes nevét;
2. ellenőrizni kell a célág pontos nevét;
3. a műveletben explicit módon meg kell adni a `sajat_1` ágat;
4. ellenőrizni kell, hogy a művelet nem használ implicit default branch értéket;
5. a commit után ellenőrizni kell a `sajat_1` branch headjét.

## Pull request
Pull request csak akkor nyitható, ha a felhasználó ezt kéri vagy előzetesen jóváhagyta. A célág nem lehet `main` külön engedély nélkül.

## Véletlen main-módosítás kezelése
Ha bármely eszköz nem tudja garantálni a célágat, a műveletet meg kell szakítani. Nem szabad feltételezni, hogy a default branch az aktív fejlesztési ág.

## A szabály felülírása
Kizárólag a repository tulajdonosának egyértelmű, erre a műveletre vonatkozó utasítása írhatja felül ezt a szabályt.