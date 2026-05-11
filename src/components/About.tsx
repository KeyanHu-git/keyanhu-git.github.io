import styles from './About.module.css'

export default function About() {
  return (
    <section className={styles.about} id="about">
      <div className={styles.inner}>
        <p className={styles.eyebrow}>· about ·</p>

        <div className={styles.grid}>
          <div className={styles.portrait}>
            <img
              src="/images/photo_navy_casual.png"
              alt="Portrait of Keyan Hu"
              loading="lazy"
            />
            <p className={styles.portraitMeta}>
              Changsha, 2026
            </p>
          </div>

          <div className={styles.body}>
            <p className={styles.bio}>
              I’m a graduate student at <em>Central South University</em>,
              working in computer vision for remote sensing — and lately on the
              ways <em>discriminative</em> and <em>diffusion-based</em> learning
              can be composed without one quietly dominating the other.
            </p>
            <p className={styles.bio}>
              The recent thread runs from change detection to soil-moisture
              downscaling to boundary refinement under conditional diffusion.
              The thing that ties them together is small:
              <em> a representation rarely fails because it is wrong —
              it fails because it carries the wrong frequency band.</em>
            </p>
            <p className={styles.bio}>
              I write here when something we finished is interesting enough
              to be re-read by a stranger.
            </p>

            <div className={styles.contact}>
              <a href="mailto:phycheor@gmail.com" className={styles.contactLink}>
                <span className={styles.contactLabel}>email</span>
                <span className={styles.contactValue}>phycheor@gmail.com</span>
              </a>
              <a
                href="https://github.com/KeyanHu-git"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.contactLink}
              >
                <span className={styles.contactLabel}>github</span>
                <span className={styles.contactValue}>KeyanHu-git</span>
              </a>
            </div>
          </div>
        </div>

        <footer className={styles.footer}>
          <p className={styles.colophon}>
            <span>set in</span>
            <em>Fraunces</em>
            <span>·</span>
            <span>Inter</span>
            <span>·</span>
            <span>JetBrains Mono</span>
          </p>
          <p className={styles.year}>2026</p>
        </footer>
      </div>
    </section>
  )
}
