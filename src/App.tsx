import Hero from './components/Hero'
import Research from './components/Research'
import About from './components/About'
import LatentOrb from './components/LatentOrb'
import styles from './App.module.css'

export default function App() {
  return (
    <div className={styles.app}>
      <Hero />
      <Research />
      <About />
      <LatentOrb />
    </div>
  )
}
