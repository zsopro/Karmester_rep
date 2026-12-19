import { useMemo, useState } from "react";
import type { ReactNode } from "react";

type Page = "overview" | "projects" | "tasks" | "agents" | "knowledge" | "settings";
type InfoKey = "autonomy" | "approvals" | "providers" | "notifications" | "project-memory" | "quality";

const navItems: { id: Page; label: string; icon: string; group: string }[] = [
  { id: "overview", label: "Áttekintés", icon: "◫", group: "MUNKATERÜLET" },
  { id: "projects", label: "Projektek", icon: "▦", group: "MUNKATERÜLET" },
  { id: "tasks", label: "Feladatok", icon: "☷", group: "MUNKATERÜLET" },
  { id: "agents", label: "Agent központ", icon: "◇", group: "INTELLIGENCIA" },
  { id: "knowledge", label: "Projektmemória", icon: "▤", group: "INTELLIGENCIA" },
  { id: "settings", label: "Beállítások", icon: "⚙", group: "RENDSZER" }
];

const projects = [
  { name: "STL Generátor", description: "3D modellezés és gyártás-előkészítés", stage: "M11 · Profil szerkesztése", progress: 68, color: "violet", tasks: "12 / 18 feladat", status: "Folyamatban" },
  { name: "Óvodai kommunikáció", description: "Szülői és intézményi kommunikáció", stage: "MVP · Értesítések", progress: 42, color: "teal", tasks: "8 / 19 feladat", status: "Tervezés" },
  { name: "Karmester", description: "AI-alapú fejlesztésirányító platform", stage: "M06 · Agent runtime", progress: 54, color: "blue", tasks: "14 / 26 feladat", status: "Aktív fejlesztés" }
];

const taskRows = [
  { title: "Agent futási életciklus és állapotkezelés", project: "Karmester", owner: "Runtime agent", status: "Folyamatban", tone: "blue", due: "Ma" },
  { title: "Sandbox jogosultsági határok ellenőrzése", project: "Karmester", owner: "Security agent", status: "Ellenőrzésre vár", tone: "amber", due: "Ma" },
  { title: "Profil újragenerálási tesztek", project: "STL Generátor", owner: "Geometry agent", status: "Kész", tone: "green", due: "Dec. 20." },
  { title: "Értesítési beállítások finomítása", project: "Óvodai kommunikáció", owner: "UI agent", status: "Tervezett", tone: "muted", due: "Dec. 22." }
];

const agentRows = [
  { name: "Kódfejlesztő", role: "Implementáció és refaktorálás", icon: "⌘", status: "Elérhető", tone: "green", skills: "TypeScript · React · API" },
  { name: "Rendszertervező", role: "Architektúra és függőségek", icon: "⌬", status: "Elérhető", tone: "green", skills: "ADR · Domain design · DAG" },
  { name: "Minőségellenőr", role: "Tesztelés és regresszió", icon: "✓", status: "Ellenőrzés alatt", tone: "amber", skills: "Vitest · E2E · Quality gates" },
  { name: "Biztonsági specialista", role: "Jogosultság és fenyegetésvizsgálat", icon: "⬡", status: "Elérhető", tone: "green", skills: "RBAC · Tenant isolation · Sandbox" }
];

const infoContent: Record<InfoKey, { title: string; body: string; detail: string }> = {
  autonomy: { title: "Autonóm végrehajtás", body: "Meghatározza, hogy a Karmester mennyi munkát végezhet el önállóan.", detail: "Javasolt induló beállítás: az agentek készíthetnek módosításokat az engedélyezett munkaterületen, de kritikus művelet, védett fájl vagy véglegesítés előtt jóváhagyást kérnek. A jogosultsági korlátokat ez a kapcsoló nem írhatja felül." },
  approvals: { title: "Jóváhagyási kapuk", body: "A feladatok bizonyos pontokon megállhatnak, amíg döntés nem születik.", detail: "A kritikus kapu blokkolja a továbblépést. Az ajánlott kapu figyelmeztet, de engedheti a folytatást. Az információs kapu csak tájékoztat. A kaputípusokat a projekt szabályai határozzák meg." },
  providers: { title: "AI-szolgáltatók", body: "A Karmester egységes felületen keresztül több AI-szolgáltatót is használhat.", detail: "A modellválasztás képesség, költség, válaszidő és adatkezelési szabály alapján történhet. A demóban kiválasztott szolgáltató csak helyi felületi állapot; nem indít valódi API-hívást és nem tárol API-kulcsot." },
  notifications: { title: "Értesítések", body: "Itt szabályozhatod, mely eseményekről kérsz jelzést.", detail: "Külön kezelhetők a kritikus hibák, jóváhagyásra váró feladatok, befejezett futások és napi összefoglalók. A csatornák tényleges kézbesítése a későbbi értesítési szolgáltatás integrációja." },
  "project-memory": { title: "Projektmemória", body: "A beszélgetésekből és dokumentumokból származó tudás rendezett, visszakereshető formában él tovább.", detail: "Az ötletek, követelmények és döntések forráshoz kötve kerülnek a projektmemóriába. A jóváhagyott specifikációt az AI nem írhatja át önállóan; a javaslat és a végleges döntés külön állapot." },
  quality: { title: "Minőségkapuk", body: "A fejlesztés ellenőrzési pontjai bizonyíték alapján értékelik az elkészült munkát.", detail: "A sikeres build önmagában nem jelent elfogadást. A típusellenőrzés, tesztek, biztonsági vizsgálatok és felhasználói validáció külön bizonyítékot adnak. A demóban látható eredmények szemléltető adatok." }
};

function Status({ children, tone = "muted" }: { children: string; tone?: string }) {
  return <span className={`status-pill ${tone}`}><i />{children}</span>;
}

function InfoButton({ info, onOpen }: { info: InfoKey; onOpen: (key: InfoKey) => void }) {
  return <button className="info-button" aria-label={`Információ: ${infoContent[info].title}`} onClick={() => onOpen(info)}>i</button>;
}

function Progress({ value, color = "blue" }: { value: number; color?: string }) {
  return <div className={`progress-track ${color}`}><span style={{ width: `${value}%` }} /></div>;
}

export default function App() {
  const [page, setPage] = useState<Page>("overview");
  const [activeInfo, setActiveInfo] = useState<InfoKey | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [search, setSearch] = useState("");
  const [autonomy, setAutonomy] = useState("approval");
  const [criticalApprovals, setCriticalApprovals] = useState(true);
  const [approvalAlerts, setApprovalAlerts] = useState(true);
  const [dailySummary, setDailySummary] = useState(true);
  const [taskAlerts, setTaskAlerts] = useState(true);
  const [provider, setProvider] = useState("Automatikus választás");
  const [saved, setSaved] = useState(false);

  const filteredTasks = useMemo(() => taskRows.filter((task) =>
    `${task.title} ${task.project} ${task.owner}`.toLowerCase().includes(search.toLowerCase())
  ), [search]);

  const changePage = (next: Page) => {
    setPage(next);
    setMobileNav(false);
    setSaved(false);
  };

  const currentLabel = navItems.find((item) => item.id === page)?.label ?? "Áttekintés";

  return (
    <div className="app-frame">
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-symbol">K<span /></div>
          <div><strong>Karmester</strong><small>DEVELOPMENT CONTROL</small></div>
        </div>
        <div className="workspace-switch">
          <div className="workspace-avatar">Z</div>
          <div><strong>Saját munkaterület</strong><small>Personal workspace</small></div>
          <span>⌄</span>
        </div>
        {["MUNKATERÜLET", "INTELLIGENCIA", "RENDSZER"].map((group) => (
          <div className="nav-group" key={group}>
            <p>{group}</p>
            {navItems.filter((item) => item.group === group).map((item) => (
              <button key={item.id} className={`nav-link ${page === item.id ? "active" : ""}`} onClick={() => changePage(item.id)}>
                <span className="nav-icon">{item.icon}</span><span>{item.label}</span>
                {item.id === "tasks" && <em>4</em>}
              </button>
            ))}
          </div>
        ))}
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">?</div>
            <strong>Ismerd meg a Karmestert</strong>
            <span>Rövid útmutató a működéshez.</span>
            <button onClick={() => setActiveInfo("project-memory")}>Útmutató megnyitása <span>↗</span></button>
          </div>
          <div className="profile-row"><div className="profile-avatar">NZ</div><div><strong>Projektgazda</strong><small>Owner · Demo</small></div><button aria-label="Beállítások" onClick={() => changePage("settings")}>⚙</button></div>
        </div>
      </aside>

      {mobileNav && <button className="mobile-scrim" aria-label="Menü bezárása" onClick={() => setMobileNav(false)} />}

      <main className="main-area">
        <header className="top-header">
          <div className="header-left">
            <button className="mobile-menu" aria-label="Navigáció" onClick={() => setMobileNav(!mobileNav)}>☰</button>
            <div className="breadcrumbs"><span>Munkaterület</span><b>/</b><strong>{currentLabel}</strong></div>
          </div>
          <div className="header-actions">
            <label className="search-box"><span>⌕</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Keresés a demóban..." /><kbd>⌘ K</kbd></label>
            <button className="icon-action" aria-label="Információ" onClick={() => setActiveInfo("quality")}>ⓘ</button>
            <button className="notification-button" aria-label="Értesítések" onClick={() => setActiveInfo("notifications")}>♧<i /></button>
            <div className="header-avatar">NZ</div>
          </div>
        </header>

        <div className="demo-banner"><span className="demo-pulse" /> INTERAKTÍV DEMÓKÖRNYEZET <span className="demo-separator">·</span> A megjelenített projektadatok szemléltető adatok.</div>

        <div className="page-content">
          {page === "overview" && <Overview onNavigate={changePage} onInfo={setActiveInfo} />}
          {page === "projects" && <Projects onInfo={setActiveInfo} />}
          {page === "tasks" && <Tasks tasks={filteredTasks} />}
          {page === "agents" && <Agents onInfo={setActiveInfo} />}
          {page === "knowledge" && <Knowledge onInfo={setActiveInfo} />}
          {page === "settings" && (
            <Settings
              autonomy={autonomy} setAutonomy={setAutonomy}
              criticalApprovals={criticalApprovals} setCriticalApprovals={setCriticalApprovals}
              approvalAlerts={approvalAlerts} setApprovalAlerts={setApprovalAlerts}
              dailySummary={dailySummary} setDailySummary={setDailySummary}
              taskAlerts={taskAlerts} setTaskAlerts={setTaskAlerts}
              provider={provider} setProvider={setProvider}
              saved={saved} onSave={() => setSaved(true)} onInfo={setActiveInfo}
            />
          )}
        </div>
        <footer className="app-footer"><span>© 2026 Karmester</span><span>Demóverzió · A funkciók egy része még fejlesztés alatt áll</span><span>Adatkezelés <b>·</b> Súgó</span></footer>
      </main>

      {activeInfo && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setActiveInfo(null); }}>
        <section className="info-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button className="modal-close" onClick={() => setActiveInfo(null)} aria-label="Bezárás">×</button>
          <div className="modal-icon">i</div>
          <p className="eyebrow">KARMESTER · INFORMÁCIÓ</p>
          <h2 id="modal-title">{infoContent[activeInfo].title}</h2>
          <p className="modal-lead">{infoContent[activeInfo].body}</p>
          <div className="modal-detail">{infoContent[activeInfo].detail}</div>
          <button className="primary-button modal-done" onClick={() => setActiveInfo(null)}>Értem</button>
        </section>
      </div>}
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function Overview({ onNavigate, onInfo }: { onNavigate: (page: Page) => void; onInfo: (key: InfoKey) => void }) {
  return <>
    <PageHeading eyebrow="SZOMBAT, DECEMBER 19. · MUNKATERÜLET" title="Jó estét! 👋" description="Itt követheted a projektjeid állapotát és a Karmester munkáját." action={<button className="primary-button" onClick={() => onNavigate("projects")}>＋ Új projekt</button>} />
    <section className="welcome-strip"><div className="welcome-art"><span>✳</span><i>✧</i><b>⌘</b></div><div><span className="welcome-label">A TE FEJLESZTÉSI KÖZPONTOD</span><h2>Az ötlettől a működő megoldásig.</h2><p>A Karmester összekapcsolja a projektmemóriát, a tervezést, az AI-agenteket és az ellenőrzött végrehajtást.</p></div><button className="welcome-link" onClick={() => onInfo("project-memory")}>Hogyan működik? <span>↗</span></button></section>
    <div className="section-title-row"><div><h2>Gyors áttekintés</h2><p>A munkaterületed pillanatképe</p></div><button className="text-button" onClick={() => onNavigate("tasks")}>Minden feladat <span>→</span></button></div>
    <div className="metrics-grid">
      <Metric icon="▦" label="Aktív projektek" value="3" note="Mindegyik elérhető" tone="purple" />
      <Metric icon="☷" label="Folyamatban" value="14" note="4 projektfeladat" tone="blue" />
      <Metric icon="✓" label="Ellenőrzésre vár" value="2" note="Jóváhagyás szükséges" tone="amber" />
      <Metric icon="◷" label="Elvégzett feladat" value="34" note="Az összes projektben" tone="teal" />
    </div>
    <div className="content-grid">
      <section className="panel projects-panel">
        <div className="panel-heading"><div><h3>Projektjeim</h3><p>Legutóbb megnyitott projektek</p></div><button className="more-button" onClick={() => onNavigate("projects")}>Összes →</button></div>
        <div className="project-list">{projects.map((project) => <div className="project-row" key={project.name}>
          <div className={`project-icon ${project.color}`}>{project.name === "STL Generátor" ? "▧" : project.name === "Karmester" ? "⌘" : "◉"}</div>
          <div className="project-main"><div className="project-title-line"><strong>{project.name}</strong><Status tone={project.color === "teal" ? "amber" : "green"}>{project.status}</Status></div><p>{project.description}</p><div className="project-progress-label"><span>{project.stage}</span><b>{project.progress}%</b></div><Progress value={project.progress} color={project.color} /><small>{project.tasks}</small></div>
          <button className="row-arrow" aria-label={`Megnyitás: ${project.name}`} onClick={() => onNavigate("projects")}>↗</button>
        </div>)}</div>
      </section>
      <section className="panel activity-panel">
        <div className="panel-heading"><div><h3>Legutóbbi aktivitás</h3><p>Mi történt a munkaterületen?</p></div><InfoButton info="quality" onOpen={onInfo} /></div>
        <div className="activity-list">
          <Activity icon="✓" tone="green" title="Build sikeresen lefutott" detail="Karmester · CI ellenőrzés" time="12 perce" />
          <Activity icon="◇" tone="purple" title="Agent profil frissítve" detail="Runtime · M06 fejlesztés" time="48 perce" />
          <Activity icon="↗" tone="blue" title="Új feladat előkészítve" detail="STL Generátor · M11" time="2 órája" />
          <Activity icon="i" tone="amber" title="Jóváhagyásra vár" detail="Karmester · Sandbox policy" time="3 órája" />
        </div>
        <button className="activity-link" onClick={() => onNavigate("tasks")}>Aktivitási napló megnyitása →</button>
      </section>
    </div>
    <div className="section-title-row lower-title"><div><h2>Fejlesztési folyamat</h2><p>A Karmester jelenlegi munkaszakasza</p></div><button className="info-inline" onClick={() => onInfo("quality")}>Hogyan mérjük a készültséget? <span>ⓘ</span></button></div>
    <section className="panel roadmap-panel">
      <div className="roadmap-top"><div><span className="stage-tag">AKTUÁLIS SZAKASZ</span><h3>M06 · Agent runtime és tool execution</h3><p>Biztonságos, ellenőrzött agent-futtatási környezet kialakítása.</p></div><div className="roadmap-percent"><strong>54%</strong><span>szemléltető állapot</span></div></div>
      <div className="roadmap-steps">{["Agent profilok","Tool jogosultságok","Sandbox és izoláció","Eredmények és audit","Teljes elfogadás"].map((step, index) => <div className={`roadmap-step ${index < 2 ? "done" : index === 2 ? "current" : ""}`} key={step}><span>{index < 2 ? "✓" : index + 1}</span><small>{step}</small></div>)}</div>
    </section>
  </>;
}

function Metric({ icon, label, value, note, tone }: { icon: string; label: string; value: string; note: string; tone: string }) {
  return <div className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function Activity({ icon, tone, title, detail, time }: { icon: string; tone: string; title: string; detail: string; time: string }) {
  return <div className="activity-row"><div className={`activity-icon ${tone}`}>{icon}</div><div><strong>{title}</strong><p>{detail}</p></div><time>{time}</time></div>;
}

function Projects({ onInfo }: { onInfo: (key: InfoKey) => void }) {
  return <>
    <PageHeading eyebrow="MUNKATERÜLET" title="Projektek" description="Minden fejlesztésed egy helyen, saját memóriával és végrehajtási tervvel." action={<button className="primary-button" onClick={() => onInfo("project-memory")}>＋ Projekt létrehozása</button>} />
    <div className="project-summary"><div><strong>3</strong><span>Összes projekt</span></div><div><strong>2</strong><span>Aktív fejlesztés</span></div><div><strong>1</strong><span>Tervezési fázis</span></div><div><strong>34</strong><span>Lezárt feladat</span></div></div>
    <div className="section-title-row"><div><h2>Projektterületek</h2><p>Válaszd ki, melyik fejlesztésen szeretnél dolgozni.</p></div><InfoButton info="project-memory" onOpen={onInfo} /></div>
    <div className="project-cards">{projects.map((project, index) => <article className="project-card" key={project.name}><div className="project-card-top"><div className={`project-icon large ${project.color}`}>{index === 0 ? "▧" : index === 1 ? "◉" : "⌘"}</div><button className="more-button">•••</button></div><Status tone={index === 1 ? "amber" : "green"}>{project.status}</Status><h3>{project.name}</h3><p>{project.description}</p><div className="project-card-stage"><span>Aktuális szakasz</span><strong>{project.stage}</strong></div><Progress value={project.progress} color={project.color} /><div className="project-card-bottom"><span>{project.tasks}</span><button onClick={() => onInfo("quality")}>Részletek <b>→</b></button></div></article>)}</div>
    <div className="notice-box"><span>ⓘ</span><p><strong>Demóadatok:</strong> a projektek és a készültségi értékek bemutató célúak. A valódi projektkapcsolat és GitHub-szinkronizáció a backend modulok befejezésével válik aktívvá.</p></div>
  </>;
}

function Tasks({ tasks }: { tasks: typeof taskRows }) {
  return <>
    <PageHeading eyebrow="MUNKATERÜLET" title="Feladatok" description="Kövesd a fejlesztési lépéseket, felelősöket és ellenőrzési állapotokat." />
    <div className="task-toolbar"><div className="filter-chip selected">Összes <b>4</b></div><div className="filter-chip">Folyamatban</div><div className="filter-chip">Ellenőrzésre vár</div><div className="filter-chip">Lezárt</div></div>
    <section className="panel task-panel"><div className="panel-heading"><div><h3>Feladatlista</h3><p>{tasks.length} megjelenített feladat</p></div><button className="more-button">Szűrés ⌄</button></div><div className="task-table"><div className="task-table-head"><span>FELADAT</span><span>PROJEKT</span><span>FELELŐS</span><span>ÁLLAPOT</span><span>HATÁRIDŐ</span></div>{tasks.map((task) => <div className="task-table-row" key={task.title}><div><strong>{task.title}</strong><small>Feladat · végrehajtási terv</small></div><span>{task.project}</span><span>{task.owner}</span><span><Status tone={task.tone}>{task.status}</Status></span><time>{task.due}</time></div>)}{tasks.length === 0 && <div className="empty-state">Nincs a keresésnek megfelelő feladat.</div>}</div></section>
    <div className="notice-box"><span>ⓘ</span><p>A feladatok státuszai a demóban szemléltető értékek. A valódi végrehajtási állapotot az Orchestrator és az ellenőrzési modulok fogják szolgáltatni.</p></div>
  </>;
}

function Agents({ onInfo }: { onInfo: (key: InfoKey) => void }) {
  return <>
    <PageHeading eyebrow="INTELLIGENCIA" title="Agent központ" description="Specializált AI-munkatársak, szabályozott eszközhasználattal." action={<button className="secondary-button" onClick={() => onInfo("autonomy")}>Agent szabályok <span>ⓘ</span></button>} />
    <div className="agent-intro"><div className="agent-orbit">✳<span>⌘</span></div><div><strong>A Karmester koordinál, az agentek végrehajtanak.</strong><p>Az agentek külön képesség- és jogosultságprofilokkal dolgoznak. Egymásnak nem adnak közvetlenül utasítást; a feladatokat a központi vezérlés osztja ki.</p></div></div>
    <div className="section-title-row"><div><h2>Specialista profilok</h2><p>Elérhető szerepkörök a demóban</p></div><InfoButton info="autonomy" onOpen={onInfo} /></div>
    <div className="agent-grid">{agentRows.map((agent) => <article className="agent-card" key={agent.name}><div className="agent-card-head"><div className="agent-avatar">{agent.icon}</div><Status tone={agent.tone}>{agent.status}</Status></div><h3>{agent.name}</h3><p>{agent.role}</p><div className="agent-skills">{agent.skills.split(" · ").map((skill) => <span key={skill}>{skill}</span>)}</div><div className="agent-card-foot"><span>Profil · Demo</span><button onClick={() => onInfo("autonomy")}>Profil és szabályok →</button></div></article>)}</div>
    <div className="notice-box"><span>ⓘ</span><p>Az itt látható agentek szerepkörök és példaprofilok. A valódi futtatás, modellkapcsolat, sandbox és költségkeret a háttérrendszer elfogadása után kapcsolható be.</p></div>
  </>;
}

function Knowledge({ onInfo }: { onInfo: (key: InfoKey) => void }) {
  return <>
    <PageHeading eyebrow="INTELLIGENCIA" title="Projektmemória" description="A projektek hosszú távú tudása, döntései és követelményei rendezett formában." action={<button className="secondary-button" onClick={() => onInfo("project-memory")}>Működés ismertetése ⓘ</button>} />
    <div className="memory-stats"><div><span>Összegyűjtött tudáselemek</span><strong>128</strong><small>3 projektből</small></div><div><span>Jóváhagyott döntések</span><strong>46</strong><small>Forráshoz kötve</small></div><div><span>Nyitott javaslatok</span><strong>7</strong><small>Felhasználói döntésre vár</small></div></div>
    <section className="panel memory-panel"><div className="panel-heading"><div><h3>Legutóbbi tudáselemek</h3><p>Demóadatok a projektmemória bemutatásához</p></div><Status tone="green">Forráskövetés</Status></div>{[{type:"DÖNTÉS",title:"A fejlesztés kizárólag a sajat_1 ágon történik.",detail:"Karmester · Fejlesztési szabályok",status:"Jóváhagyva",tone:"green"},{type:"KÖVETELMÉNY",title:"A jóváhagyott specifikációt az AI nem írhatja át önállóan.",detail:"Karmester · Master specification",status:"Jóváhagyva",tone:"green"},{type:"ÖTLET",title:"A felhasználói felület minden fontos beállításhoz adjon magyarázatot.",detail:"Karmester · Demótervezés",status:"Javaslat",tone:"amber"}].map((item) => <div className="memory-row" key={item.title}><div className="memory-type">{item.type}</div><div><strong>{item.title}</strong><p>{item.detail}</p></div><Status tone={item.tone}>{item.status}</Status></div>)}</section>
    <div className="notice-box"><span>ⓘ</span><p>A projektmemória nem egyszerű chat-előzmény: a tudáselemek eredetét, jóváhagyását és specifikációs verzióját is nyomon kell követnie.</p></div>
  </>;
}

function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (value: boolean) => void; label: string; description: string }) {
  return <div className="setting-row"><div><strong>{label}</strong><p>{description}</p></div><button className={`toggle ${checked ? "on" : ""}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><span /></button></div>;
}

function Settings(props: {
  autonomy: string; setAutonomy: (value: string) => void;
  criticalApprovals: boolean; setCriticalApprovals: (value: boolean) => void;
  approvalAlerts: boolean; setApprovalAlerts: (value: boolean) => void;
  dailySummary: boolean; setDailySummary: (value: boolean) => void;
  taskAlerts: boolean; setTaskAlerts: (value: boolean) => void;
  provider: string; setProvider: (value: string) => void;
  saved: boolean; onSave: () => void; onInfo: (key: InfoKey) => void;
}) {
  return <>
    <PageHeading eyebrow="RENDSZER" title="Beállítások" description="Állítsd be, hogyan dolgozzon veled a Karmester." action={<button className="primary-button" onClick={props.onSave}>Beállítások mentése</button>} />
    <div className="settings-layout">
      <nav className="settings-nav"><a className="current" href="#general">Általános</a><a href="#execution">Végrehajtás</a><a href="#notifications">Értesítések</a><a href="#providers">AI-szolgáltatók</a><a href="#security">Biztonság</a></nav>
      <div className="settings-content">
        <section className="panel settings-panel" id="general"><div className="settings-heading"><div><h3>Általános működés</h3><p>A munkaterület alapértelmezett viselkedése</p></div></div><div className="setting-row"><div><strong>Felület nyelve</strong><p>A menük és rendszerüzenetek nyelve.</p></div><select defaultValue="hu"><option value="hu">Magyar</option><option value="en">English</option></select></div><div className="setting-row"><div><strong>Megjelenés</strong><p>Az alkalmazás vizuális témája.</p></div><select defaultValue="dark"><option value="dark">Sötét</option><option value="light">Világos</option><option value="system">Rendszer szerint</option></select></div></section>
        <section className="panel settings-panel" id="execution"><div className="settings-heading"><div><h3>Végrehajtás és autonómia</h3><p>Határozd meg, mikor dolgozhat önállóan a rendszer.</p></div><InfoButton info="autonomy" onOpen={props.onInfo} /></div><div className="setting-row"><div><strong>Agent működési módja</strong><p>Az agentek önállóságának szintje.</p></div><select value={props.autonomy} onChange={(e) => props.setAutonomy(e.target.value)}><option value="approval">Jóváhagyás fontos lépéseknél</option><option value="guided">Vezetett végrehajtás</option><option value="suggest">Csak javaslatok</option></select></div><div className="setting-row"><div><strong>Kritikus műveletek jóváhagyása</strong><p>Védett ág, külső publikálás és visszafordíthatatlan művelet előtt.</p></div><button className={`toggle ${props.criticalApprovals ? "on" : ""}`} role="switch" aria-checked={props.criticalApprovals} onClick={() => props.setCriticalApprovals(!props.criticalApprovals)}><span /></button></div><div className="setting-explainer"><span>ⓘ</span><p><strong>Fontos:</strong> ezek a beállítások nem adhatnak több jogosultságot az agentnek, mint amit a biztonsági policy engedélyez.</p><InfoButton info="approvals" onOpen={props.onInfo} /></div></section>
        <section className="panel settings-panel" id="notifications"><div className="settings-heading"><div><h3>Értesítések</h3><p>Válaszd ki, milyen eseményekről kérsz jelzést.</p></div><InfoButton info="notifications" onOpen={props.onInfo} /></div><Toggle checked={props.approvalAlerts} onChange={props.setApprovalAlerts} label="Jóváhagyásra váró műveletek" description="Azonnali jelzés, ha döntés szükséges a folytatáshoz." /><Toggle checked={props.taskAlerts} onChange={props.setTaskAlerts} label="Feladatállapot-változások" description="Értesítés fontos feladatok indulásakor és lezárásakor." /><Toggle checked={props.dailySummary} onChange={props.setDailySummary} label="Napi összefoglaló" description="Rövid áttekintés a projektek előrehaladásáról." /></section>
        <section className="panel settings-panel" id="providers"><div className="settings-heading"><div><h3>AI-szolgáltatók</h3><p>Modellválasztás és szolgáltatói stratégia.</p></div><InfoButton info="providers" onOpen={props.onInfo} /></div><div className="setting-row"><div><strong>Alapértelmezett útválasztás</strong><p>A Karmester melyik szolgáltatót részesítse előnyben?</p></div><select value={props.provider} onChange={(e) => props.setProvider(e.target.value)}><option>Automatikus választás</option><option>OpenAI</option><option>Anthropic</option><option>Google</option><option>Helyi modell</option></select></div><div className="setting-explainer"><span>ⓘ</span><p>A szolgáltatóváltás célja, hogy a Karmester ne függjön egyetlen AI-modelltől vagy gyártótól.</p></div></section>
        <section className="panel settings-panel" id="security"><div className="settings-heading"><div><h3>Biztonság és hozzáférés</h3><p>A jogosultságok és titkok központi védelme.</p></div><Status tone="green">Alapelv aktív</Status></div><div className="security-points"><span>✓ Tenant-adatok elkülönítése</span><span>✓ Titkok központi kezelése</span><span>✓ Agentenkénti eszközengedélyek</span><span>✓ Auditálható műveletek</span></div><div className="setting-explainer"><span>ⓘ</span><p>A demó nem kezel valódi hozzáférési kulcsokat. API-kulcsot ne illessz be erre a felületre.</p></div></section>
        {props.saved && <div className="saved-message"><span>✓</span> A demóbeállítások frissültek ebben a böngésző-munkamenetben.</div>}
        <div className="settings-bottom"><span>A beállítások itt csak a demó felületén érvényesülnek.</span><button className="primary-button" onClick={props.onSave}>Beállítások mentése</button></div>
      </div>
    </div>
  </>;
}
