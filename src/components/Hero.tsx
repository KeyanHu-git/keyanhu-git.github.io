import { useEffect, useRef } from 'react'
import { initLatentShader } from '../lib/latentShader'
import styles from './Hero.module.css'

export default function Hero() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    const dispose = initLatentShader(canvasRef.current)
    return dispose
  }, [])

  return (
    <section className={styles.hero}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />

      <div className={styles.veil} aria-hidden="true" />

      <div className={styles.content}>
        <p className={styles.eyebrow}>· latent space ·</p>
        <h1 className={styles.name}>
          <span>Keyan</span>
          <span className={styles.italic}> Hu</span>
        </h1>
        <p className={styles.subtitle}>
          Notes on remote-sensing learning,<br />
          conditional diffusion, and the work of <em>boundaries</em>.
        </p>
        <p className={styles.meta}>
          <span>graduate student</span>
          <span className={styles.dot}>·</span>
          <span>central south university</span>
          <span className={styles.dot}>·</span>
          <span>changsha</span>
        </p>
      </div>

      <div className={styles.scrollHint} aria-hidden="true">
        <span>scroll</span>
        <span className={styles.scrollLine} />
      </div>
    </section>
  )
}
