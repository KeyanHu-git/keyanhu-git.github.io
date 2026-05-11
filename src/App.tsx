import BackgroundScene from './components/BackgroundScene'
import Hero from './components/Hero'
import Research from './components/Research'
import About from './components/About'
import LatentOrb from './components/LatentOrb'
import Cursor from './components/Cursor'
import styles from './App.module.css'

export default function App() {
  return (
    <div className={styles.app}>
      <BackgroundScene />
      <main className={styles.main}>
        <Hero />
        <Research />
        <About />
      </main>
      <LatentOrb />
      <Cursor />
    </div>
  )
}
