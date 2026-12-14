import {CaregiverDirectory} from "../../caregivers/directory";
import styles from "../../cats/cats.module.css";
export default function Stays(){
  return <main className={styles.page}><h1>پیگیری نگهداری موقت</h1><CaregiverDirectory personal/></main>;
}
