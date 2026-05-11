import styles from './Issue.module.css'

type Work = {
  num: string
  title: React.ReactNode
  dek: string
  venue: string
  role: string
  links: { label: string; href: string }[]
}

const works: Work[] = [
  {
    num: '01',
    title: (
      <>
        Discriminative &amp; <em>Diffusion-based</em>, integrated.
      </>
    ),
    dek: 'A two-stage pipeline that lets each model own what it is good at.',
    venue: 'IEEE TPAMI · 2026',
    role: 'Second author',
    links: [
      { label: 'arXiv →', href: 'https://arxiv.org/abs/2507.01573' },
      { label: 'Code →', href: 'https://github.com/KeyanHu-git/IDGBR' }
    ]
  },
  {
    num: '02',
    title: (
      <>
        On <em>Change</em>, as spatial consistency.
      </>
    ),
    dek: 'A Siamese head with co-registration baked in as inductive bias.',
    venue: 'IEEE J-STARS · 2025',
    role: 'Second author',
    links: [
      { label: 'arXiv →', href: 'https://arxiv.org/abs/2503.20734' },
      { label: 'DOI →', href: 'https://doi.org/10.1109/JSTARS.2025.3555849' }
    ]
  }
]

/**
 * Single paper-coloured personal page. Cover · Works · Margin · Contact.
 * No per-paper full-page treatment any more — works live as a compact
 * editorial list within the same page.
 */
export default function Issue() {
  return (
    <div className={styles.issue} id="cover">
      <div className={styles.frame}>

        {/* ============ COVER ============ */}
        <section className={styles.cover}>
          <div className={styles.coverRow}>
            <div className={styles.coverMeta}>
              <div className={styles.coverIssue}>Issue Nº 01</div>
              <div className={styles.coverSub}>2026 / Spring</div>
              <hr className={styles.thinRule} />
              <div className={styles.coverSub}>
                Central&nbsp;South<br />
                University<br />
                Changsha, CN
              </div>
            </div>

            <div className={styles.coverTitle}>
              <h2 className={styles.coverTitleH}>
                The work of <em>boundaries</em>.
              </h2>
              <p className={styles.coverDek}>
                Notes on conditional diffusion, cross-modal generative
                models, and the quiet work of where one model in a pipeline
                ends and the next begins.
              </p>
            </div>

            <aside className={styles.coverPhoto}>
              <div className={styles.coverStamp}>
                Cover Story
                <small>Spring 2026</small>
              </div>
              <img src="/images/photo_navy_casual.png" alt="Portrait of Keyan Hu" />
              <p className={styles.coverCaption}>
                Keyan Hu, Changsha, autumn 2025. Photographed for this issue.
              </p>
            </aside>
          </div>
        </section>

        {/* ============ WORKS — compact editorial list ============ */}
        <section className={styles.works} id="works">
          <header className={styles.worksHead}>
            <span className={styles.worksLabel}>Works</span>
            <span className={styles.worksCount}>Two published</span>
          </header>

          <ol className={styles.worksList}>
            {works.map((w) => (
              <li key={w.num} className={styles.work}>
                <div className={styles.workNum}>§ {w.num}</div>

                <div className={styles.workBody}>
                  <h3 className={styles.workTitle}>{w.title}</h3>
                  <p className={styles.workDek}>{w.dek}</p>

                  <div className={styles.workFoot}>
                    <span className={styles.workVenue}>{w.venue}</span>
                    <span className={styles.workDot}>·</span>
                    <span className={styles.workRole}>{w.role}</span>
                  </div>
                </div>

                <ul className={styles.workLinks}>
                  {w.links.map((l) => (
                    <li key={l.label}>
                      <a href={l.href} target="_blank" rel="noopener noreferrer">
                        {l.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        {/* ============ MARGIN / About ============ */}
        <section className={styles.margin} id="margin">
          <div className={styles.marginGrid}>
            <aside className={styles.marginSide}>
              <div className={styles.marginLabel}>
                <em>Notes</em> from the margin.
              </div>
              <div className={styles.marginByline}>
                Editor's letter<br />
                Issue Nº 01<br />
                Spring 2026
              </div>
            </aside>

            <div className={styles.marginMain}>
              <h3 className={styles.marginH}>
                Where one model ends, the next begins.
              </h3>
              <p>
                I'm a graduate student at Central&nbsp;South&nbsp;University,
                working on conditional diffusion and cross-modal generative
                models.
              </p>
              <p>
                I write here when something we finished is interesting
                enough to be re-read by a stranger.
              </p>
              <p className={styles.marginSig}>— Keyan</p>
            </div>

            <aside className={styles.marginRight}>
              <div className={styles.contactBlock}>
                <div className={styles.contactLbl}>Get in touch</div>
                <div className={styles.contactVal}>
                  <a href="mailto:phycheor@gmail.com">phycheor@gmail.com</a>
                </div>
              </div>
              <div className={styles.contactBlock}>
                <div className={styles.contactLbl}>Code</div>
                <div className={styles.contactVal}>
                  <a href="https://github.com/KeyanHu-git" target="_blank" rel="noopener noreferrer">
                    github.com/KeyanHu-git
                  </a>
                </div>
              </div>
              <div className={styles.contactBlock}>
                <div className={styles.contactLbl}>Affiliation</div>
                <div className={styles.contactVal}>
                  Central&nbsp;South<br />University
                </div>
              </div>
              <div className={styles.colophon}>
                Set in Fraunces, Inter,<br />
                JetBrains Mono · Issue Nº 01 ·<br />
                Spring 2026
              </div>
            </aside>
          </div>
        </section>

        <footer className={styles.foot}>
          <span>Keyan Hu · Issue Nº 01 · Spring 2026</span>
          <span className={styles.footDot}>·</span>
          <span>Made in Changsha, on paper</span>
        </footer>

      </div>
    </div>
  )
}
