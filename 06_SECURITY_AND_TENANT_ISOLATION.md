# Karmester – biztonság és tenantizoláció

## Alapkövetelmények
- Minden felhasználói adat tenant-scope-olt.
- Tenant-határ nem csak UI-szabály: adatbázis-, API-, worker-, cache-, artifact- és keresési szinten is érvényesül.
- Minden kritikus belső művelet újraellenőrzi a jogosultságot.
- Alapértelmezett tiltás; minimális jogosultság.
- Audit és titokmaszkolás minden érzékeny műveletnél.

## Identity és hozzáférés
RBAC/ABAC, membership, projekt- és repository-szintű scope, sessionvédelem, rate limit, CSRF/CORS policy, bemenetvalidálás és objektumszintű engedélyezés.

## Secrets & Credential Management
- Külön Vault és Credential Broker.
- Kulcs nem kerül promptba, agent kontextusba, forráskódba vagy normál naplóba.
- Agent műveletet kér; a Broker szerveroldalon hajtja végre a jogosult API-hívást.
- Titkosítás tároláskor és továbbításkor, rotáció, lejárat, visszavonás, audit és maszkolás.
- Zero-knowledge opció csak külön tervezési és biztonsági audit után ígérhető.

## Agent sandbox
- Izolált fájlrendszer és folyamat.
- Korlátozott hálózat és engedélyezett domainek.
- CPU/memória/idő/token/költség limitek.
- Eszközönkénti és projektenkénti jogosultság.
- Nem megbízható skill vagy repository tartalom nem válhat magasabb szintű utasítássá.
- Agent nem férhet hozzá más tenant adataihoz vagy titkaihoz.

## GitHub
GitHub App-alapú, minimális repository jogosultság; csak a felhasználó által kiválasztott repók. Minden branch- és írásművelet előtt explicit célág- és policyellenőrzés szükséges. A Karmester projekt aktuális szabálya: kizárólag `sajat_1` fejlesztési ág, `main` felhasználói engedély nélkül érinthetetlen.

## Incidenskezelés
Auditálható észlelés, hozzáférés-visszavonás, kulcsrotáció, érintett tenantok azonosítása, incidensnapló, értesítés és helyreállítási terv.