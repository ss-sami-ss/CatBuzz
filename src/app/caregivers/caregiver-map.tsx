"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { PublicCaregiverSummary } from "@/shared/contracts/caregivers";
import { CatMap } from "../home/cat-map";
import type { Bounds } from "../home/discovery";

export function CaregiverMap({ rows, applyBounds }: {
  rows: PublicCaregiverSummary[] | null;
  applyBounds: (bounds: Bounds) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const cells = useMemo(() => {
    const groups = new Map<string, { center: [number, number]; members: PublicCaregiverSummary[] }>();
    for (const row of rows ?? []) {
      const { cellId, center } = row.publicArea;
      if (!center) continue;
      const group = groups.get(cellId);
      if (group) group.members.push(row);
      else groups.set(cellId, { center, members: [row] });
    }
    return groups;
  }, [rows]);
  const markers = useMemo(() => Array.from(cells, ([id, { center, members }]) => ({
    id, center, needs: [],
    name: members.length === 1 ? members[0]!.publicArea.label : `${members[0]!.publicArea.label}، ${members.length.toLocaleString("fa-IR")} نگهدارنده`,
  })), [cells]);
  const active = selected ? cells.get(selected) : undefined;
  return <>
    <p>نشانگرها مرکز محدودهٔ عمومی نگهدارندگان را نشان می‌دهند.</p>
    <CatMap cats={markers} selectedId={selected} select={setSelected} applyBounds={applyBounds} alwaysShowSearch
      label="نقشهٔ نگهدارندگان" fallback="نقشه در دسترس نیست. می‌توانید از فهرست نگهدارندگان استفاده کنید." />
    {active && <ul aria-label="نگهدارندگان محدودهٔ انتخابی">{active.members.map(({ id, username }) =>
      <li key={id}><Link href={`/caregivers/${id}`}><bdi>{username}</bdi></Link></li>)}</ul>}
  </>;
}
