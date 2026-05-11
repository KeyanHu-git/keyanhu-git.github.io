import styles from './Issue.module.css'

/**
 * Issue — paper-coloured editorial spread.
 *
 * Per the user's standing instruction, the feature articles intentionally
 * say only *what* was made, not how. The marginalia and results spines
 * have been removed; what remains is: title, dek, one sentence of plain
 * statement, the venue / role / authors, and links to the public artifacts.
 */
export default function Issue() {
  return (
    <div className={styles.issue}>
      <div className={styles.frame}>

        {/* ============ COVER ============ */}
        <section className={styles.cover} id="cover">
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
                Notes on conditional diffusion, cross-modal generative models,
                and the quiet work of where one model in a pipeline ends and
                the next begins.
              </p>
            </div>

            <aside className={styles.coverPhoto}>
              <div className={styles.coverStamp}>
                Cover Story
                <small>p. 02 — § 01</small>
              </div>
              <img src="/images/photo_navy_casual.png" alt="Portrait of Keyan Hu" />
              <p className={styles.coverCaption}>
                Keyan Hu, Changsha, autumn 2025. Photographed for this issue.
              </p>
            </aside>
          </div>

          <div className={styles.toc}>
            <div className={styles.tocHeader}>
              <span className={styles.tocLabel}>In this issue</span>
              <span className={styles.tocCount}>Two features · One letter</span>
            </div>
            <ul className={styles.tocList}>
              <li className={styles.tocItem}>
                <span className={styles.tocNum}>§ 01</span>
                <a href="#f-01" className={styles.tocTitle}>
                  Discriminative &amp; <em>Diffusion</em>, integrated.
                </a>
                <span className={styles.tocDots} />
                <span className={styles.tocVenue}>TPAMI · 2026</span>
              </li>
              <li className={styles.tocItem}>
                <span className={styles.tocNum}>§ 02</span>
                <a href="#f-02" className={styles.tocTitle}>
                  On <em>Change</em>, as spatial consistency.
                </a>
                <span className={styles.tocDots} />
                <span className={styles.tocVenue}>J-STARS · 2025</span>
              </li>
              <li className={styles.tocItem}>
                <span className={styles.tocNum}>—</span>
                <a href="#margin" className={styles.tocTitle}>
                  <em>Notes</em> from the margin.
                </a>
                <span className={styles.tocDots} />
                <span className={styles.tocVenue}>Editor's letter</span>
              </li>
            </ul>
          </div>
        </section>

        {/* ============ FEATURE § 01 — IDGBR ============ */}
        <article className={styles.feature} id="f-01">
          <div className={styles.featureGrid}>
            <aside className={styles.fSide}>
              <div className={styles.anchor}>§ 01 / Feature</div>
              <div className={styles.venue}><em>IEEE TPAMI</em></div>
              <div className={styles.venueYear}>2026</div>
              <div className={styles.role}>Second author</div>

              <div className={styles.authors}>
                <div className={styles.authorsLabel}>Authors</div>
                <ul>
                  <li>Hao Wang</li>
                  <li className={styles.me}>Keyan Hu</li>
                  <li>Xin Guo</li>
                  <li>Haifeng Li</li>
                  <li>Chao Tao</li>
                </ul>
              </div>
            </aside>

            <div className={styles.fMain}>
              <h2 className={styles.fHeadline}>
                Discriminative &amp; <em>Diffusion-based</em>, integrated.
              </h2>
              <p className={styles.fDek}>
                A two-stage pipeline that lets each model own
                what it is good at.
              </p>

              <hr className={styles.fShortRule} />

              <div className={styles.fRead}>
                <a href="https://arxiv.org/abs/2507.01573" target="_blank" rel="noopener noreferrer">
                  Read on arXiv <span className={styles.arr}>→</span>
                </a>
                <a href="https://github.com/KeyanHu-git/IDGBR" target="_blank" rel="noopener noreferrer">
                  Code <span className={styles.arr}>→</span>
                </a>
              </div>
            </div>
          </div>
        </article>

        {/* ============ FEATURE § 02 — SChanger ============ */}
        <article className={styles.feature} id="f-02">
          <div className={styles.featureGrid}>
            <aside className={styles.fSide}>
              <div className={styles.anchor}>§ 02 / Feature</div>
              <div className={styles.venue}><em>IEEE J-STARS</em></div>
              <div className={styles.venueYear}>2025</div>
              <div className={styles.role}>Second author</div>

              <div className={styles.authors}>
                <div className={styles.authorsLabel}>Authors</div>
                <ul>
                  <li>Ziyu Zhou</li>
                  <li className={styles.me}>Keyan Hu</li>
                  <li>Yutian Fang</li>
                  <li>Xiaoping Rui</li>
                </ul>
              </div>
            </aside>

            <div className={styles.fMain}>
              <h2 className={styles.fHeadline}>
                On <em>Change</em>,<br />as spatial consistency.
              </h2>
              <p className={styles.fDek}>
                A Siamese head with co-registration baked in
                as inductive bias.
              </p>

              <hr className={styles.fShortRule} />

              <div className={styles.fRead}>
                <a href="https://arxiv.org/abs/2503.20734" target="_blank" rel="noopener noreferrer">
                  Read on arXiv <span className={styles.arr}>→</span>
                </a>
                <a href="https://doi.org/10.1109/JSTARS.2025.3555849" target="_blank" rel="noopener noreferrer">
                  DOI <span className={styles.arr}>→</span>
                </a>
              </div>
            </div>
          </div>
        </article>

        {/* ============ MARGIN / About ============ */}
        <section className={styles.essay} id="margin">
          <div className={styles.essayGrid}>
            <aside className={styles.essaySide}>
              <div className={styles.essayLabel}>
                <em>Notes</em> from the margin.
              </div>
              <div className={styles.essayByline}>
                Editor's letter<br />
                Issue Nº 01<br />
                Spring 2026
              </div>
            </aside>

            <div className={styles.essayMain}>
              <h2 className={styles.essayH}>
                Where one model ends, the next begins.
              </h2>

              <p>
                I'm a graduate student at Central&nbsp;South&nbsp;University,
                working on conditional diffusion and cross-modal generative
                models.
              </p>
              <p>
                I write here when something we finished is interesting enough
                to be re-read by a stranger.
              </p>

              <p className={styles.essaySig}>— Keyan</p>
            </div>

            <aside className={styles.essayRight}>
              <div className={styles.essayBlock}>
                <div className={styles.essayLbl}>Get in touch</div>
                <div className={styles.essayVal}>
                  <a href="mailto:phycheor@gmail.com">phycheor@gmail.com</a>
                </div>
              </div>
              <div className={styles.essayBlock}>
                <div className={styles.essayLbl}>Code</div>
                <div className={styles.essayVal}>
                  <a href="https://github.com/KeyanHu-git" target="_blank" rel="noopener noreferrer">
                    github.com/KeyanHu-git
                  </a>
                </div>
              </div>
              <div className={styles.essayBlock}>
                <div className={styles.essayLbl}>Affiliation</div>
                <div className={styles.essayVal}>
                  Central&nbsp;South<br />University
                </div>
              </div>
              <div className={styles.essayColophon}>
                Set in Fraunces, Inter,<br />
                JetBrains Mono · Issue Nº 01 ·<br />
                Spring 2026
              </div>
            </aside>
          </div>
        </section>

        {/* ============ FOOTER ============ */}
        <footer className={styles.foot}>
          <span>Keyan Hu · Issue Nº 01 · Spring 2026</span>
          <span>·</span>
          <span>Made in Changsha, on paper</span>
        </footer>

      </div>
    </div>
  )
}
