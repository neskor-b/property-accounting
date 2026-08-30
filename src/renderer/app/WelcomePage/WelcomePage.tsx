import styles from '../WelcomePage.module.css';

export function WelcomePage() {
  return (
    <section className={styles.card} aria-labelledby="page-title">
      <h1 id="page-title">Облік майна</h1>
      <p>Керуйте майном, операціями та документами в одному місці.</p>
    </section>
  );
}
