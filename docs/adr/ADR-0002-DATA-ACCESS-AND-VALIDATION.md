# ADR-0002 – Adat-hozzáférés, tenant scope és validáció

- **Státusz:** elfogadott implementációs döntés az M00/M01 fejlesztéshez.
- **Kapcsolódó szakasz:** M00, M01.
- **Döntés:** 2026-12-19.

## Kontextus
A Karmester tenantizolációja adatbázis-szinten is érvényesítendő. A választott megoldásnak támogatnia kell a PostgreSQL tranzakciókat, a Row-Level Security (RLS) policy-ket, a migrációk auditálását és a típusos TypeScript domainkódot.

## Döntés
- **ORM/adat-hozzáférés:** Drizzle ORM + PostgreSQL pg driver.
- **Migráció:** verziózott SQL migrációk; a séma TypeScriptben is leképezve.
- **Validáció:** Zod, a már létező közös contracts csomaggal egységesen.
- **Tenant scope:** tranzakció-local PostgreSQL set_config('app.tenant_id', ..., true) és RLS policy. A tenant kontextust kizárólag hitelesített membership alapján állíthatja be a szerver.
- **Queue:** BullMQ/Redis bevezetése M03/M06 előtt, a tartós taskmodell és retry/idempotencia szerződések meghatározása után. Nem vezetünk be queue-t pusztán előre.

## Indoklás
Drizzle közel marad a PostgreSQL lekérdezési és tranzakciós modelljéhez, így az RLS és a tranzakcióhatárok explicit módon láthatók. Ez illeszkedik a minimális, ellenőrizhető kód elvéhez. A Zod már része a közös contracts csomagnak, így nincs szükség párhuzamos validációs rendszerre.

## Biztonsági következmények
- Tenant-owned táblákon RLS és FORCE ROW LEVEL SECURITY szükséges.
- Tenant context csak tranzakción belül, set_config(..., true) használatával állítható be.
- A tenant nélküli lekérdezés nem adhat vissza tenant-owned rekordot.
- A sessions és users azonosítási táblák külön, szűkített szerveroldali hozzáférési réteget igényelnek; a session lookup minden esetben token hash alapján történik.
- A migrációs/admin jogosultság nem használható runtime request kiszolgálására.

## Visszavonási feltétel
A döntés felülvizsgálandó, ha a Drizzle nem támogatja megfelelően a szükséges migrációs, tranzakciós vagy típusbiztonsági követelményeket, illetve a prototípus mérhető hátrányt mutat.
