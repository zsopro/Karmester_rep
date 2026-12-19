# M02 – Projektmemória és specifikáció

**Állapot:** első domain- és API-szelet implementálva, CI-ellenőrzés alatt.
**Kódfőterületek:** apps/api/src/projects, packages/database, packages/contracts.

## Adatmodell
- Project: tenanton belüli fejlesztési projekt.
- RepositoryBinding: providerfüggetlen repo-kapcsolat és credential reference (secret nélkül).
- ProjectSource: beszélgetésből, fájlból, manuális vagy külső forrásból származó tartalom, SHA-256 hash-sel.
- Conversation: projektbeszélgetés életciklusa.
- SessionState: felhasználónkénti fókusz, aktuális téma, parkolás és folytatás.
- KnowledgeItem: idea, decision, requirement vagy risk; státuszai proposed/accepted/rejected/deferred.
- SpecificationVersion: verziózott, checksumozott specifikáció.
- ExecutionState: külön, verziózott végrehajtási állapot.

## Fontos konzisztenciaszabályok
1. A forrás és a belőle kinyert állítás külön rekord; a knowledge item forráshoz köthető.
2. Az újonnan rögzített tudás alapállapota proposed. Elfogadás csak hitelesített felhasználói művelettel történik.
3. A jóváhagyott specifikáció új verzióval váltható le; korábbi tartalom nem írható felül.
4. A jóváhagyott master specification és az execution state külön adatmodell.
5. Egyszerre egy approved specifikáció lehet aktív projektenként; a jóváhagyás projekt-sor zárolásával tranzakcióban történik.
6. A fókuszállapot egyedi tenant/project/user kulcsú; frissítése upsert.
7. Minden domain rekord tenant RLS védelem alatt áll.

## Első API-funkciók
- Projekt létrehozás/listázás/részletek.
- Forrás rögzítése és lekérdezése.
- Knowledge item javaslat és felhasználói döntés.
- Beszélgetés létrehozása és állapotváltása.
- Specifikáció draft verzió létrehozása, listázása és owner/admin jóváhagyása.
- Fókusz lekérdezése, parkolása és folytatása.

## Nyitott M02 feladatok
- Beszélgetésből AI/determinisztikus tudáskinyerő pipeline és confidence threshold.
- Source excerpt és provenance pontos pozíciói (üzenet, fájl, sor/tartomány).
- Ütköző követelmények és döntések konfliktuskezelése.
- Master Specification szerkesztési diff és approval UI.
- Execution State változás kizárólag M03 Orchestrator által történő írása.
- RepositoryBinding CRUD és provider-validáció (M04).
- Export/snapshot és visszaállítás.
- Adatmegőrzési, törlési és privacy workflow.

M02 csak a forráseredet, jóváhagyási és tenantizolációs negatív tesztek teljesülése után zárható le.
