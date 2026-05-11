import styles from './Issue.module.css'

/**
 * Issue — paper-coloured editorial spread following the Magazine grid:
 *   • Masthead (top bar)
 *   • Cover meta + portrait
 *   • Table of contents
 *   • § 01 Feature — IDGBR (TPAMI)
 *   • § 02 Feature — SChanger (J-STARS)
 *   • Editor's letter (About)
 *   • Colophon (footer)
 *
 * Twelve-column grid (12 / 8 / 4 at the standard breakpoints).
 * Three typefaces with zero job overlap.
 */
export default function Issue() {
  return (
    <div className={styles.issue}>
      <div className={styles.frame}>

        {/* ============ MASTHEAD ============ */}
        <header className={styles.masthead}>
          <div className={styles.mastheadLeft}>
            <div className={styles.brand}>Keyan <em>Hu</em></div>
            <div className={styles.mastheadMeta}>Issue Nº 01 · Spring 2026</div>
          </div>
          <nav className={styles.mastheadNav}>
            <a href="#cover">Cover</a>
            <a href="#f-01">§ 01</a>
            <a href="#f-02">§ 02</a>
            <a href="#margin">Margin</a>
          </nav>
        </header>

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
                Notes on conditional diffusion, cross-modal generative models, and
                the quiet trade between what each model in a pipeline <em>is</em>,
                and <em>is not</em>, allowed to be right about.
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
                Reading: Olah &amp; Carter, "Circuits," 2020.
              </p>
            </aside>
          </div>

          {/* table of contents */}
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
                What if you let each model own what it's good at — the
                discriminator owning the semantics, the diffusion model
                owning the boundary?
              </p>

              <hr className={styles.fShortRule} />

              <div className={styles.fBody}>
                <p className={styles.fFirst}>
                  Dense semantic segmentation tugs in two directions at once.
                  Large-region correctness asks the model to be confidently
                  blunt; pixel-accurate boundaries ask it to be sharply honest
                  about ambiguity. A single backbone, asked to do both, ends
                  up averaging — fluent in the middle of the object, mush at
                  the edge.
                </p>
                <p>
                  IDGBR refuses the average. Stage&nbsp;I freezes a
                  discriminative backbone — a SegFormer, say — and lets it
                  emit a coarse mask the way it knows how. Stage&nbsp;II
                  hands that mask, alongside the original image, to a latent
                  diffusion refiner conditioned on both. The diffusion model,
                  trained on its native task of high-frequency detail, treats
                  the coarse mask as a structural prior and recovers the
                  boundary the discriminator gave up on.
                </p>
                <p>
                  The same pipeline transfers across <em>five</em> datasets
                  — binary and multi-class, building footprints and road
                  networks, Potsdam and Vaihingen — without retraining the
                  backbone. The argument is small but worth the bother:{' '}
                  <em>composition beats unification</em> when the failure
                  modes of two models are complementary instead of redundant.
                </p>
              </div>

              <div className={styles.pull}>
                "A representation rarely fails because it is wrong — it fails
                because it carries the wrong frequency band."
                <cite>— The thread that ties this work</cite>
              </div>

              {/* results spine — Distill-style metric grid */}
              <div className={styles.spine}>
                <div className={styles.spineH}>Boundary refinement, five datasets</div>
                <div className={styles.spineGrid}>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>CHN6-CUG</div>
                    <div className={styles.spineVal}>↑</div>
                    <div className={styles.spineMetric}>Roads, binary</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>FGFD</div>
                    <div className={styles.spineVal}>↑</div>
                    <div className={styles.spineMetric}>Binary</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>WHU-Building</div>
                    <div className={styles.spineVal}>↑</div>
                    <div className={styles.spineMetric}>Binary</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>Potsdam</div>
                    <div className={styles.spineVal}>↑</div>
                    <div className={styles.spineMetric}>8-class</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>Vaihingen</div>
                    <div className={styles.spineVal}>↑</div>
                    <div className={styles.spineMetric}>8-class</div>
                  </div>
                </div>
                <p className={styles.spineFoot}>
                  SegFormer ⇢ SD-v1.5 latent diffusion · cond DINOv2 ViT-g/14
                  · seed 0 · ema 0.9999
                </p>
              </div>

              <div className={styles.fRead}>
                <a href="https://arxiv.org/abs/2507.01573" target="_blank" rel="noopener noreferrer">
                  Read on arXiv <span className={styles.arr}>→</span>
                </a>
                <a href="https://github.com/KeyanHu-git/IDGBR" target="_blank" rel="noopener noreferrer">
                  Code <span className={styles.arr}>→</span>
                </a>
              </div>
            </div>

            <aside className={styles.fMargin}>
              <div className={styles.sidenote}>
                <span className={styles.snNum}>① on composition</span>
                <p className={styles.snBody}>
                  The frozen backbone is the constraint that makes the
                  diffusion refiner addressable. Without it, the refiner has
                  no anchor for <em>what</em> to refine, and we'd be back to
                  text-to-image's familiar drifts.
                </p>
              </div>
              <div className={styles.sidenote}>
                <span className={styles.snNum}>② on cost</span>
                <p className={styles.snBody}>
                  Stage&nbsp;I is amortised: any pre-trained segmenter
                  qualifies. The marginal cost of IDGBR is one
                  diffusion sampling pass per inference image — measurable,
                  and within reach of a single GPU.
                </p>
              </div>
              <div className={styles.sidenote}>
                <span className={styles.snNum}>③ on transfer</span>
                <p className={styles.snBody}>
                  Across all five datasets the same Stage&nbsp;II checkpoint
                  is reused. Only the label-embedding head changes — a hint
                  that <em>boundaries</em>, as a visual prior, generalise
                  more readily than <em>classes</em>.
                </p>
              </div>
            </aside>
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
                On <em>Change</em>, <br />as spatial consistency.
              </h2>
              <p className={styles.fDek}>
                Bitemporal change detection is starved of paired data.
                We use a single-temporal head as a prior, and the geometry
                of co-registration as an inductive bias.
              </p>

              <hr className={styles.fShortRule} />

              <div className={styles.fBody}>
                <p className={styles.fFirst}>
                  The pairing problem in change detection is real and
                  expensive — each labelled example needs two temporally
                  separated, geometrically aligned scenes plus a pixel-level
                  delta. SChanger sidesteps it by pretraining on the cheaper
                  upstream task — single-temporal semantic segmentation —
                  then fine-tuning a shared-weight Siamese head whose
                  Extended Temporal Fusion Module re-targets semantics from{' '}
                  <em>all instances</em> to <em>changed instances</em>.
                </p>
                <p>
                  The second move is geometric. Change between two
                  co-registered scenes happens at the same pixel coordinate
                  in both — a fact that any architecture ignoring it leaves
                  on the table. We inject it as large-kernel attention
                  applied to both temporal feature stacks before the fusion
                  head, recovering F1 numbers that outpace published
                  baselines on every benchmark we touched.
                </p>
              </div>

              <div className={styles.spine}>
                <div className={styles.spineH}>F1 across six benchmarks</div>
                <div className={styles.spineGrid}>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>LEVIR-CD</div>
                    <div className={styles.spineVal}>92.87</div>
                    <div className={styles.spineMetric}>F1</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>CDD</div>
                    <div className={styles.spineVal}>97.62</div>
                    <div className={styles.spineMetric}>F1</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>LEVIR-CD+</div>
                    <div className={styles.spineVal}>86.43</div>
                    <div className={styles.spineMetric}>F1</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>WHU-CD</div>
                    <div className={styles.spineVal}>93.20</div>
                    <div className={styles.spineMetric}>F1</div>
                  </div>
                  <div className={styles.spineCell}>
                    <div className={styles.spineDs}>SYSU-CD</div>
                    <div className={styles.spineVal}>84.58</div>
                    <div className={styles.spineMetric}>F1</div>
                  </div>
                </div>
                <p className={styles.spineFoot}>
                  Siamese + ETFM · large-kernel spatial-consistency attention ·
                  pretrained on single-temporal seg.
                </p>
              </div>

              <div className={styles.fRead}>
                <a href="https://arxiv.org/abs/2503.20734" target="_blank" rel="noopener noreferrer">
                  Read on arXiv <span className={styles.arr}>→</span>
                </a>
                <a href="https://doi.org/10.1109/JSTARS.2025.3555849" target="_blank" rel="noopener noreferrer">
                  DOI <span className={styles.arr}>→</span>
                </a>
              </div>
            </div>

            <aside className={styles.fMargin}>
              <div className={styles.sidenote}>
                <span className={styles.snNum}>① on pretext</span>
                <p className={styles.snBody}>
                  Calling single-temporal seg a "pretext" task understates
                  what's transferred. The instance-feature priors it learns
                  survive the fine-tune intact — and there's plenty of
                  single-temporal data to go around.
                </p>
              </div>
              <div className={styles.sidenote}>
                <span className={styles.snNum}>② on co-registration</span>
                <p className={styles.snBody}>
                  Most CD architectures treat the two scenes as i.i.d. inputs
                  to a fusion head. That throws away the strongest known
                  prior: <em>change happens at the same coordinate in
                  both</em>.
                </p>
              </div>
            </aside>
          </div>
        </article>

        {/* ============ ESSAY / About ============ */}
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
                A representation rarely fails because it is wrong.
              </h2>

              <p>
                It fails because it carries the wrong <em>frequency band</em>.
              </p>
              <p>
                I'm a graduate student at Central&nbsp;South&nbsp;University.
                The two papers in this issue look like they're about
                different problems — one is a refinement pipeline for dense
                segmentation, the other is a Siamese head for change
                detection — but they're really the same observation in two
                voices. Whenever a single model is asked to be right about
                both a region and its boundary, or about both an instance
                and the change to it, one of those answers comes back
                blurry.
              </p>
              <p>
                The work in here is mostly about{' '}
                <em>declining to ask</em>: building pipelines where two
                models, each strong in its own frequency band, get to keep
                their strengths and hand the rest to a partner.
              </p>
              <p>
                I write in this margin when something we finished is
                interesting enough to be re-read by a stranger. The next
                issue will be on cross-modal latent geometry — when two
                modalities should share a representation, and when sharing
                is itself the cause of failure.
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
                  Central&nbsp;South<br />
                  University
                </div>
              </div>
              <div className={styles.essayBlock}>
                <div className={styles.essayLbl}>Currently reading</div>
                <p className={styles.essayReading}>
                  <em>Diffusion Models Beat GANs</em>, Dhariwal &amp; Nichol;
                  <em>Distilling the Knowledge in a Neural Network</em>,
                  Hinton &amp; al.
                </p>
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
