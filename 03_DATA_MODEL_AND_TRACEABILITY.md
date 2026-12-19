# Karmester – adatmodell és nyomon követhetőség

## Alapelv
A Markdown dokumentáció emberileg olvasható specifikáció és napló. A gépi igazságforrás strukturált, migrálható adatmodell és tartós eseményrendszer. Minden rekord tenant- és projektkontextussal rendelkezik, ahol releváns.

## Fő entitások

| Entitás | Feladat |
|---|---|
| Tenant, User, Membership | Felhasználói és szervezeti izoláció |
| Project, RepositoryBinding | Projekt és engedélyezett repository kapcsolat |
| Source, Conversation, SessionState | Forrás, beszélgetés és aktív munkamenet |
| Idea, Decision, Requirement, Risk | Kinyert és jóváhagyott projektinformáció |
| SpecificationVersion | Verziózott, jóváhagyott terv |
| Stage, Task, Dependency | Fejlesztési terv és DAG |
| Agent, AgentRun, Skill, SkillVersion | Végrehajtók és képességcsomagok |
| FileIdentity, CodeSymbol, DependencyEdge | Fájl- és kódegység-index |
| Patch, ChangeSet, Lease, Provenance | Módosítás és eredet |
| TestDefinition, TestRun, Evidence | Ellenőrzés és bizonyíték |
| Approval, AuditEvent, UsageRecord | Jóváhagyás, audit és költség |
| SecretReference, ProviderConfig | Titokra hivatkozás és provider-beállítás |

## Stabil azonosítók
Példák:
- Projekt: `PRJ-001`
- Követelmény: `REQ-001`
- Feladat: `TASK-001`
- Teszt: `TEST-001`
- Fájl: `PRJ-001-F-000124`

A fájlazonosító nem változik átnevezés vagy helyváltoztatás esetén. Ha fájl több projektet szolgál, több kapcsolata lehet és `SHARED MODULE` jelölést kap.

## Nyomon követési lánc
Követelmény → elfogadási kritérium → szakasz/feladat → agent run → skill/model/provider → patch → fájl/kódegység → commit → tesztfuttatás → bizonyíték → elfogadási döntés.

A lánc minden eleme visszakereshető, időbélyegzett és tenant-scope-olt.

## Forrás és konzisztencia
- Minden kinyert állítás őrizze meg a forráshivatkozást és a kinyerési bizonyosságot.
- Konfliktus esetén ne írjuk felül csendben a korábbi adatot.
- Redundáns tárolásnál legyen kijelölt elsődleges forrás, verzió, checksum, konzisztencia-ellenőrzés, konfliktusfeloldás, backup és recovery.
- Fájl átnevezése, mozgatása és törlése külön esemény.
- AI által javasolt állapot csak javaslat; a tényleges státuszt bizonyíték alapján a rendszer állítja be.

## Státuszok
Követelmény/fejlesztési egység: `PLANNED`, `READY`, `IN_PROGRESS`, `BLOCKED`, `IMPLEMENTED`, `TECHNICALLY_VERIFIED`, `USER_VALIDATION_REQUIRED`, `ACCEPTED`, `REJECTED`, `DEFERRED`.

## Bizonyíték érvényessége
Minden tesztbizonyíték commit SHA-hoz, buildhez, konfigurációhoz és tesztverzióhoz kapcsolódik. Kód- vagy környezetváltozáskor a rendszer újraértékeli, hogy a korábbi bizonyíték érvényes-e.