import { ContactContent } from "../home/footer-dialogs";
import styles from "../home/landing.module.css";

export default function ContactPage() {
  const email = process.env.CATBUZZ_CONTACT_EMAIL;
  return <main className={styles.info}>
    <h1>تماس با ما</h1>
    <ContactContent email={email} />
  </main>;
}
