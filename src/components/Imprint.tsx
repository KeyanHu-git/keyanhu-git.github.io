import styles from './Imprint.module.css'

/**
 * The cinnabar imprint seal — a publisher's strip that sits between the
 * cinematic dark hero and the paper-coloured Issue below.
 *
 * Visually it does three jobs:
 *   • Carries the publication's masthead (brand · issue · nav).
 *   • Bridges the two colour systems: cinnabar exists in both the hero
 *     (warm rust particles) and the Issue (drop caps, em accents).
 *   • Reframes the dark→paper contrast as an *intended* seam — the
 *     cover band of a printed publication, not a vestigial gradient.
 */
export default function Imprint() {
  return (
    <aside className={styles.imprint} aria-label="Issue masthead">
      <div className={styles.frame}>
        <div className={styles.brand}>
          Keyan <em>Hu</em>
        </div>
        <div className={styles.center}>
          <span className={styles.issue}>Issue Nº 01</span>
          <span className={styles.dot}>·</span>
          <span className={styles.season}>Spring 2026</span>
        </div>
        <nav className={styles.nav}>
          <a href="#cover">Cover</a>
          <a href="#f-01">§ 01</a>
          <a href="#f-02">§ 02</a>
          <a href="#margin">Margin</a>
        </nav>
      </div>
    </aside>
  )
}
