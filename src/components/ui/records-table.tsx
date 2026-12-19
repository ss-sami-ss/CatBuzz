import type { ReactNode } from "react";
import styles from "./records-table.module.css";

type RecordRow = { id: string; cells: ReactNode[] };

export const recordDate = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeZone: "Asia/Tehran" });
export const recordTime = new Intl.DateTimeFormat("fa-IR", { timeStyle: "short", timeZone: "Asia/Tehran" });

export function RecordsTable({ label, columns, rows }: { label: string; columns: string[]; rows: RecordRow[] }) {
  return <table className={styles.table} aria-label={label} role="table">
    <thead role="rowgroup"><tr role="row">
      {columns.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}
    </tr></thead>
    <tbody role="rowgroup">{rows.map(row => <tr key={row.id} role="row">
      {columns.map((column, i) => <td key={column} role="cell">
        <span className={styles.mobileLabel} aria-hidden="true">{column}</span>
        <div className={styles.value}>{row.cells[i] ?? "—"}</div>
      </td>)}
    </tr>)}</tbody>
  </table>;
}
