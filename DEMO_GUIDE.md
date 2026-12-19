# Karmester interaktív demó – használati útmutató

**Cél:** a Karmester tervezett felhasználói élményének kipróbálása a háttérrendszer teljes befejezése előtt.

## Elérhető nézetek

- **Áttekintés:** munkaterületi összefoglaló, projektállapotok, aktivitás és fejlesztési folyamat.
- **Projektek:** a többprojektű munkaterület és a projektenkénti haladás bemutatása.
- **Feladatok:** kereshető, szemléltető feladatlista.
- **Agent központ:** specialista profilok, képességek és felelősségi körök.
- **Projektmemória:** forráshoz kötött ötletek, követelmények és döntések bemutatása.
- **Beállítások:** nyelv, megjelenés, autonómia, jóváhagyási kapuk, értesítések, AI-szolgáltató és biztonsági alapelvek.

## Kipróbálható interakciók

1. Navigálj a bal oldali menüvel az oldalak között.
2. Nyisd meg az „i” információs gombokat: részletes magyarázatot kapsz az adott funkcióról.
3. A Beállítások oldalon változtasd meg az agent működési módját és az értesítési kapcsolókat.
4. Válassz másik AI-szolgáltatót az útválasztási listából.
5. Használd a felső keresőt a feladatok szűrésére.
6. Keskeny böngészőablakban vagy telefonon nyisd meg a hamburger menüt.

## Fontos korlátozások

Ez a verzió **interaktív frontend-demó**, nem a teljes SaaS-rendszer. A projektek, feladatok, agentek, aktivitások és mérőszámok szemléltető adatok. A beállítások a jelenlegi böngésző-munkamenet React-állapotában változnak; nincs tartós mentés, backend API-hívás, valódi agent-futtatás, AI-szolgáltató kapcsolat vagy GitHub-művelet.

A demóban látható státuszok nem bizonyítják a háttérmodulok készültségét. A hiteles projektállapotot továbbra is a kód, a tesztek és a commithez kötött CI-bizonyíték határozza meg.

## Helyi indítás

A repository gyökerében:

```bash
corepack enable
pnpm install
pnpm dev:web
```

A Vite fejlesztői szerver alapértelmezett címe: http://127.0.0.1:5173

## Következő integrációs lépések

1. A demó komponenseinek bekötése valós, tenant-scoped API-végpontokra.
2. Projekt-, task-, workflow- és agentadatok betöltése a backendből.
3. Beállítások validált szerveroldali mentése és auditálása.
4. Információs tartalmak összekötése a végleges dokumentációval és jogosultsági szabályokkal.
5. E2E tesztek desktop és mobil nézetre.
