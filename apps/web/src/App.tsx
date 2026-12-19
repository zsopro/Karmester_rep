/**
 * Temporary M00 application shell.
 * This is intentionally a small foundation, not the final dashboard design.
 * Navigation, project views and live operational state are introduced in L0/M09.
 */
export default function App() {
  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">K</div>
        <div>
          <p className="eyebrow">FEJLESZTÉSIRÁNYÍTÓ PLATFORM</p>
          <h1>Karmester</h1>
        </div>
        <span className="environment-tag">M00 · ALAPOZÁS</span>
      </header>

      <section className="welcome-panel" aria-labelledby="welcome-title">
        <p className="section-kicker">A rendszer építése megkezdődött</p>
        <h2 id="welcome-title">Egy helyen a projektek, a döntések és a végrehajtás.</h2>
        <p className="intro">
          A Karmester fejlesztési alapja készül. Ebben a szakaszban a stabil
          projektstruktúra, a biztonságos konfiguráció és az ellenőrizhető
          buildfolyamat kap elsőbbséget.
        </p>
        <div className="status-row">
          <span className="status-dot" />
          <span>Fejlesztési alapozás</span>
          <span className="status-value">FOLYAMATBAN</span>
        </div>
      </section>

      <footer>Korai fejlesztői váz · A funkcionális modulok az M00 lezárása után épülnek rá.</footer>
    </main>
  );
}
