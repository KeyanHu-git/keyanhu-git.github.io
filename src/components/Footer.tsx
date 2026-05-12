import styles from './Footer.module.css'

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.row}>
        <span>Keyan Hu</span>
        <span className={styles.dot}>·</span>
        <span>Central South University</span>
        <span className={styles.dot}>·</span>
        <span>Changsha, 2026</span>
      </div>
      <div className={styles.row}>
        <a href="mailto:phycheor@gmail.com">phycheor@gmail.com</a>
        <span className={styles.dot}>·</span>
        <a
          href="https://github.com/KeyanHu-git"
          target="_blank"
          rel="noopener noreferrer"
        >
          github.com/KeyanHu-git
        </a>
      </div>
    </footer>
  )
}
