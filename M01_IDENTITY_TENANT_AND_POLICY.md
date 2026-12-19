# M01 – Identity, tenant és policy

**Állapot:** implementáció folyamatban, elfogadásra vár.
**Kapcsolódó ADR:** ADR-0002.
**Kódfőterületek:** apps/api/src/auth, packages/database.

## Adatmodell
- User: globális felhasználói identitás, normalizált e-mail és jelszóhash.
- Tenant: elkülönített munkaterület.
- Membership: user–tenant kapcsolat és tenanton belüli szerep.
- Session: tenant-bound, lejáró és visszavonható munkamenet.
- AuditEvent: biztonsági és tenantműveleti események.

## Hitelesítés
- Scrypt jelszóhash: N=16384, r=8, p=1, 16 bájtos salt, 64 bájtos kulcs.
- 256 bites opaque session token; az adatbázisban csak SHA-256 hash tárolható.
- HttpOnly session cookie, SameSite=Lax, Secure production környezetben.
- Külön, olvasható CSRF cookie; módosító kéréseknél header + cookie + szerveroldali hash ellenőrzés.
- Session lejárat és explicit visszavonás.
- A session tenantja alapján minden kéréskor újraellenőrizzük a membershipet, ezért a szerepkörváltozás és eltávolítás azonnal érvényesül.
- Regisztráció, bejelentkezés, aktuális session és kijelentkezés API.
- Auth végpontokon IP-alapú rate limit.

## Tenantizoláció
A tenant-owned táblák PostgreSQL RLS és FORCE ROW LEVEL SECURITY védelmet kapnak. A tenant kontextus kizárólag tranzakció-local set_config segítségével állítható be. A CI RLS integrációs tesztje nem superuser adatbázis-szereppel fut, mert a PostgreSQL superuser megkerüli az RLS-t.

A tenant kontextus csak a hitelesített sessionből származhat; kliens által küldött tenant ID önmagában nem jogosultság.

## RBAC
- Owner: tenant és tagság teljes kezelése, billing és specifikáció jóváhagyása.
- Admin: napi tenant/memberség-kezelés, de nem adhat owner/admin jogosultságot és nem kezelheti az owner tagságot.
- Developer: projekt- és repository-munka.
- Viewer: csak olvasás.

A role és permission kizárólag szerveroldali membership rekordból származik.

## Megvalósított végpontok
- POST /auth/register
- POST /auth/login
- GET /auth/me
- POST /auth/logout
- GET /auth/members
- POST /auth/members
- PATCH /auth/members/:userId/role
- DELETE /auth/members/:userId

A tageltávolítás visszavonja a tenantban érvényes sessionjeit és audit eseményt rögzít.

## Elfogadási tesztek
- Jelszóhash pozitív/negatív teszt.
- Tenant RLS: context nélkül nincs adat; tenant A nem olvashatja tenant B rekordjait; cross-tenant insert elutasítva.
- Regisztráció/login/logout és CSRF.
- Membership meghívás, role módosítás, eltávolítás és session-visszavonás.
- Role escalation tiltása.

## Még nyitott M01 feladatok
- E-mail-verifikáció és jelszó-visszaállítás biztonságos tokenfolyamattal.
- MFA/TOTP és recovery kódok.
- Meghívófolyamat nem regisztrált felhasználóknak.
- Tulajdonosátadás és utolsó owner védelme.
- Distributed rate limit több API-példányhoz.
- Credential Broker/Vault és secret rotáció.
- Audit lekérdezési API, retention és PII-redaction ellenőrzés.
- RLS policy-k és runtime DB role jogosultságok teljes production hardeningje.

M01 nem zárható le, amíg a nyitott kritikus biztonsági feladatok és negatív tesztek nincsenek teljesítve.
