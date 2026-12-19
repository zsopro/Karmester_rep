# Karmester – technológiai döntések és ADR-folyamat

## Döntési elv
A technológiai javaslat nem válik automatikusan kötelező döntéssé. Minden jelentős választás Architecture Decision Record (ADR) dokumentumban rögzítendő, indoklással, alternatívákkal, kockázattal és visszavonhatósággal.

## Vizsgálandó területek
- Frontend és design system.
- Backend/API és moduláris architektúra.
- Adatbázis, migráció és keresés.
- Eseménykezelés, queue és workflow.
- Agent runtime és sandbox.
- AI provider abstraction és modellrouting.
- GitHub App és repository adapter.
- Tesztelés, CI/CD és observability.
- Titokkezelés, objektumtár és backup.

## Értékelési szempontok
Biztonság, karbantarthatóság, teljesítmény, ökoszisztéma, fejlesztői produktivitás, üzemeltetési költség, skálázhatóság, hordozhatóság, licenc és későbbi bővíthetőség.

## Prototípus-követelmény
A kritikus technológiai kockázatokat kis, mérhető prototípussal kell ellenőrizni. A prototípus nem írhatja át a Master Specificationt.

## ADR sablon
- ID és cím;
- státusz: proposed/accepted/deprecated/superseded;
- kontextus és döntési kérdés;
- vizsgált alternatívák;
- döntés és indoklás;
- következmények és kockázatok;
- bizonyíték/prototípus;
- jóváhagyó és dátum.

A konkrét stack kiválasztása a M00 technológiai alapozásának része; addig technológiaspecifikus kód nem kerülhet a stabil architektúra magjába.