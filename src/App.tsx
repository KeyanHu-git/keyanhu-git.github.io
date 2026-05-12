import BackgroundScene from './components/BackgroundScene'
import Hero from './components/Hero'
import ParticleSection from './components/ParticleSection'
import Footer from './components/Footer'
import styles from './App.module.css'

/**
 * One visual language for the whole page: dark cinematic, particle cloud
 * as the sole medium. The cloud transports between four targets as the
 * user scrolls:
 *
 *   Keyan Hu  →  Discriminative  →  Change  →  Boundaries
 *
 * No paper section, no gradient transition, no second visual register.
 * The Fraunces shapes are the *destination* of the particles; the
 * meta and links are static dim type that hangs underneath.
 */
export default function App() {
  return (
    <div className={styles.app}>
      <BackgroundScene />
      <main className={styles.main}>
        <Hero />

        <ParticleSection
          id="work-01"
          particleText="Discriminative"
          eyebrow="§ 01  ·  TPAMI 2026  ·  second author"
          dek="A two-stage pipeline that lets each model own what it is good at."
          meta="// integration of discriminative + diffusion-based generative learning"
          links={[
            { label: 'arXiv', href: 'https://arxiv.org/abs/2507.01573' },
            { label: 'Code',  href: 'https://github.com/KeyanHu-git/IDGBR' }
          ]}
        />

        <ParticleSection
          id="work-02"
          particleText="Change"
          italic
          eyebrow="§ 02  ·  IEEE J-STARS 2025  ·  second author"
          dek="A Siamese head with co-registration baked in as inductive bias."
          meta="// change detection through semantic shift + spatial consistency"
          links={[
            { label: 'arXiv', href: 'https://arxiv.org/abs/2503.20734' },
            { label: 'DOI',   href: 'https://doi.org/10.1109/JSTARS.2025.3555849' }
          ]}
        />

        <ParticleSection
          id="about"
          particleText="Boundaries"
          italic
          eyebrow="—  about"
          dek="Graduate student at Central South University. I work on conditional diffusion and cross-modal generative models — and on the quiet trade of where one model in a pipeline ends and the next begins."
          meta="// I write here when something we finished is interesting enough to be re-read by a stranger."
        />

        <Footer />
      </main>
    </div>
  )
}
