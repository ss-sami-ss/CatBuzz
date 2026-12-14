import {AdoptionBoard} from "../../caregivers/adoption-board";
import styles from "../../cats/cats.module.css";

export default function MyCare(){
  return <main className={styles.page}>
    <h1>سرپرستی و نگهداری من</h1>
    <AdoptionBoard personal/>
  </main>;
}
