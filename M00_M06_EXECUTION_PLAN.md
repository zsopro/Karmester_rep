# M00–M06 végrehajtási terv

**Verzió:** 1.0
**Állapot:** végrehajtás alatt
**Célág:** `sajat_1`
**Kizárt ág:** `main` (felhasználói külön engedélye nélkül változatlan)

Ez a terv az M00–M06 szakaszok teljes, egymásra épülő végrehajtási és elfogadási kapuit rögzíti. A szakasz csak akkor zárható le, ha a kód, a tesztek, a dokumentáció és a commithez kötött bizonyíték együtt teljesíti az elfogadási kritériumokat.

## Végrehajtási szabályok

1. Minden tasknak stabil azonosítója, felelősségi modulja, függősége és elfogadási kritériuma van.
2. A függő szakasz nem kerülhető meg sikertelen kritikus kapuval.
3. Minden automatikus javítás után újra kell futtatni az érintett ellenőrzéseket és a regressziós csomagot.
4. A kód és a kommentek együtt változnak; a publikus API-k, invariánsok, jogosultsági határok és nem nyilvánvaló döntések kommentáltak.
5. A tesztbizonyíték konkrét commit SHA-hoz, workflow runhoz és konfigurációhoz kötött.
6. A tenantizolációt negatív tesztekkel kell igazolni; UI-szintű elrejtés nem elfogadható biztonsági kontroll.
7. AI-kimenet soha nem módosíthat hiteles projektállapotot validálás és policy-ellenőrzés nélkül.
8. Repository-írás kizárólag explicit `branch: "sajat_1"` paraméterrel történhet.

## M00 – Fejlesztési alap és platformkeret

- [x] TASK-M00-BASE – pnpm workspace, React/Vite, Fastify és shared contracts kezdeti váza.
- [x] TASK-M00-API-ISOLATION – API-alkalmazás konstrukciójának elválasztása a hálózati indítástól.
- [x] TASK-M00-TEST-BASE – API liveness és shared contract unit tesztek létrehozása.
- [x] TASK-M00-CI-TEST – CI bővítése tesztfuttatással.
- [x] TASK-M00-LOCK – pnpm-lock.yaml létrehozva; frozen-lockfile telepítés sikeres CI install lépésben.
- [ ] TASK-M00-LINT – lint és formázási szabályok.
- [ ] TASK-M00-CONFIG – központi, sémaellenőrzött környezetkonfiguráció.
- [ ] TASK-M00-OBS – strukturált log, request ID, redaction és hibatípusok.
- [x] TASK-M00-DB – PostgreSQL migráció, tranzakció-local tenant scope és nem-superuser RLS prototípus tesztekkel.
- [ ] TASK-M00-QUEUE – queue/worker retry, idempotencia és graceful shutdown prototípus.
- [ ] TASK-M00-ARCH – L0–L9 modulhatárok és importszabályok.
- [ ] TASK-M00-ACCEPT – tiszta checkout, teljes CI és dokumentált M00 elfogadás.

**M00 elfogadási kapu:** lockfile-alapú tiszta telepítés; lint, typecheck, unit/contract tesztek és build zöld; konfigurációs negatív teszt; DB tranzakció/migráció prototípus; log/trace/redaction ellenőrzés; branch-scope védelem.

## M01 – Identity, tenant és policy

- [x] TASK-M01-USER – User, Tenant, Membership és Session adatmodell, migrációval.
- [x] TASK-M01-AUTH – scrypt jelszóhash, hash-elt opaque session token, cookie és session lifecycle.
- [x] TASK-M01-TENANT – tenant context feloldás szerveroldali membership alapján, minden kérésnél újraellenőrizve.
- [x] TASK-M01-RBAC – owner/admin/developer/viewer szerveroldali permission policy.
- [x] TASK-M01-OBJECT – tenanton belüli projekt-hozzáférés és membership ellenőrzés; repository policy M04-ben bővül.
- [x] TASK-M01-CSRF – double-submit CSRF, session lejárat és visszavonás; CORS allowlist még nyitott.
- [x] TASK-M01-RATE – auth végpontok rate limitje; többpéldányos/distributed backend még nyitott.
- [x] TASK-M01-AUDIT – auth és tagsági események auditálása.
- [x] TASK-M01-RLS – PostgreSQL RLS/FORCE RLS és tranzakció-local tenant scope.
- [x] TASK-M01-NEGATIVE – cross-tenant read/write, tenant nélküli query és role-eszkaláció tesztelve.

### M01 további biztonsági feladatok
- [ ] E-mail-verifikáció, jelszó-visszaállítás és MFA.
- [ ] Nem regisztrált felhasználó meghívása, owner transfer és utolsó owner védelem.
- [ ] Credential Broker/Vault, secret rotáció és production DB role hardening.
- [ ] Distributed rate limit, CORS allowlist és audit retention.

**M01 elfogadási kapu:** tenant-A hitelesített kérés semmilyen úton nem olvashatja/módosíthatja tenant-B adatait; minden tiltott művelet explicit 401/403 választ ad; session titok nem tárolódik nyersen; auth események auditáltak.

## M02 – Projektmemória és specifikáció

- [x] TASK-M02-PROJECT – Project domain és tenant-scoped API; RepositoryBinding adatmodell elkészült.
- [x] TASK-M02-SOURCE – Source, Conversation és SessionState domain és API.
- [x] TASK-M02-KNOWLEDGE – Idea, Decision, Requirement és Risk javaslatok, user döntési státuszokkal.
- [x] TASK-M02-SPEC – verziózott, checksumozott specifikáció; owner/admin jóváhagyás, execution state külön.
- [x] TASK-M02-TRACE – source ID, időbélyeg, content hash, confidence és source excerpt.
- [ ] TASK-M02-CONFLICT – ellentmondás és bizonytalan hozzárendelés kezelése felhasználói jóváhagyással.
- [x] TASK-M02-FOCUS – per-user fókusz, parkolás/folytatás és conversation lifecycle.
- [ ] TASK-M02-EXPORT – projektmemória export és visszaállítható snapshot.
- [x] TASK-M02-TEST – tenant-scope, source hash, knowledge, spec approval és focus integrációs tesztek; konfliktusteszt még nyitott.

**M02 elfogadási kapu:** a jóváhagyott specifikáció AI által nem írható felül; minden kinyert állítás visszavezethető a forrására; tenant-scope minden rekordnál érvényes.

## M03 – Tervezés és workflow

- [ ] TASK-M03-STAGE – Stage, Task, Dependency és AcceptanceCriteria modell.
- [x] TASK-M03-DAG – determinisztikus DAG validálás, ciklusdetektálás és topologikus sorrend.
- [x] TASK-M03-STATE – explicit task állapotgép és retry backoff függvény.
- [ ] TASK-M03-GATE – információs, ajánlott és kritikus kötelező kapuk.
- [ ] TASK-M03-APPROVAL – felhasználói jóváhagyás, checkpoint, pause/resume/cancel.
- [ ] TASK-M03-IDEMPOTENCY – idempotency key, retry policy és duplicate execution védelem.
- [ ] TASK-M03-PLAN-CHANGE – tervverziózás és hatáselemzés; csak érintett feladatok invalidálása.
- [ ] TASK-M03-RESOURCE – idő-, token-, költség- és párhuzamossági keretek.
- [ ] TASK-M03-TEST – DAG és state-machine unit tesztek létrejöttek; CI-igazolás még hátravan.

**M03 elfogadási kapu:** ciklikus vagy tiltott terv nem indítható; kritikus kapu blokkol; ismételt kérés nem hoz létre duplikált végrehajtást; tervmódosítás megőrzi az igazolt, nem érintett részeket.

## M04 – Repository és Code Intelligence

- [ ] TASK-M04-REPO – providerfüggetlen Repository Gateway interfész.
- [ ] TASK-M04-GITHUB – GitHub adapter olvasási műveletekkel és minimális scope-pal.
- [ ] TASK-M04-BRANCH – explicit branch policy és védett ágak műveleti ellenőrzése.
- [ ] TASK-M04-FILES – fájl-, commit-, diff- és blob-lekérdezés.
- [ ] TASK-M04-IDENTITY – stabil FileIdentity, átnevezés és mozgatás kezelése.
- [ ] TASK-M04-INDEX – nyelvi adapteres szimbólum- és függőségindex első támogatott nyelvekkel.
- [ ] TASK-M04-CAPABILITY – shared module és capability profil.
- [ ] TASK-M04-PROVENANCE – task/agent/file/patch/commit kapcsolatok alapja.
- [ ] TASK-M04-TEST – mock provider, branch policy, scope és index regresszió.

**M04 elfogadási kapu:** repo művelet csak engedélyezett repositoryra és explicit branchre futhat; read-only és write scope elkülönül; minden módosítás visszakereshető.

## M05 – AI provider, skill és kontextus

- [ ] TASK-M05-PROVIDER – egységes provider/model adapter szerződés.
- [ ] TASK-M05-ROUTING – capability-, költség-, latency- és policy-alapú modellrouting.
- [ ] TASK-M05-SKILL – verziózott Skill Registry, eredet és megbízhatósági szint.
- [ ] TASK-M05-SKILL-VALIDATION – skill manifest, jogosultság és bemeneti/kimeneti séma ellenőrzés.
- [ ] TASK-M05-CONTEXT – tokenmért kontextusmanifest, forrásprioritás és redaction.
- [ ] TASK-M05-OUTPUT – strukturált AI-output és schema validation.
- [ ] TASK-M05-TRUST – prompt injection és nem megbízható repository/skill tartalom elkülönítése.
- [ ] TASK-M05-COST – token-, költség- és provider usage accounting.
- [ ] TASK-M05-TEST – provider contract, invalid output, budget és injection tesztek.

**M05 elfogadási kapu:** provider cserélhető domainlogika módosítása nélkül; AI-output validálatlanul nem írhat állapotot; titok nem kerül promptba/logba; költségkeret túllépése kontrolláltan leállítja a futást.

## M06 – Agent runtime és tool execution

- [ ] TASK-M06-AGENT – AgentProfile, AgentRun és lifecycle modell.
- [ ] TASK-M06-SCHEDULER – task indítás, státusz, timeout, cancellation és heartbeat.
- [ ] TASK-M06-TOOL-REGISTRY – deklaratív Tool Registry, verziózott input/output szerződések.
- [ ] TASK-M06-PERMISSION – agent-, projekt-, fájl-, eszköz- és hálózati jogosultságok.
- [ ] TASK-M06-EXECUTOR – izolált worker végrehajtó és adapter boundary.
- [ ] TASK-M06-SANDBOX – külön munkakönyvtár, read/write allowlist, erőforráslimitek, process isolation.
- [ ] TASK-M06-CREDENTIAL – Credential Broker hivatkozásalapú hozzáféréssel; nyers secret nem jut az agenthez.
- [ ] TASK-M06-RESULT – AgentResult contract, artifact és provenance.
- [ ] TASK-M06-BUDGET – token/idő/költség és futtatási limit.
- [ ] TASK-M06-RECOVERY – crash, timeout, cancel, retry és orphan run kezelés.
- [ ] TASK-M06-LOCAL – helyi runtime adapter interfész és biztonságos előkészítés.
- [ ] TASK-M06-SECURITY – sandbox escape, path traversal, tool escalation, SSRF és cross-tenant negatív tesztek.
- [ ] TASK-M06-ACCEPT – end-to-end agent run, audit és reprodukálható tesztbizonyíték.

**M06 elfogadási kapu:** egy agent csak a kiosztott eszközöket, fájlokat, hálózati célokat és erőforrásokat érheti el; minden futás izolált, leállítható, auditált és reprodukálható; a result contract validált; secret nem kerül agent-környezetbe.

## Kifejezett határ

M07 multi-agent párhuzamosítás, fájl lease/patch queue és integrációs workflow nem része ennek a végrehajtási tartománynak. M06 végén csak az egy agent biztonságos futtatásához szükséges runtime- és tool-interfészek készülnek el; M07 koordinálja majd több agent közös munkáját.
