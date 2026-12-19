import { and, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { simaCats, simaDemoCenter } from "@/app/home/discovery";
import type { CatNeed } from "@/shared/contracts/cats";
import { MapQuery, type PublicMapItem } from "@/shared/contracts/map";
import type { Db } from "../db/client";
import { cats } from "../db/schema";
import { ok, parseQuery, withApi } from "../http/respond";
import { PUBLIC_CELL_DEG, publicCellCenter } from "./public-cell";

const MAP_ITEM_LIMIT = 500;
const PUBLIC_CELL_SIZES = [PUBLIC_CELL_DEG, 0.05, 0.1];
const demoIds = simaCats.map(cat => cat.id);
type Query = z.output<typeof MapQuery>;
type MapRow = {
  cell_id: string;
  count: number;
  id: string | null;
  name: string | null;
  needs: z.output<typeof CatNeed>[] | null;
  last_seen_day: string | null;
  sample_members?: {id:string;name:string|null;needs:z.output<typeof CatNeed>[]}[] | null;
};

async function readPublicMap(db: Db, { bbox, zoom, needs, catName }: Query): Promise<z.output<typeof PublicMapItem>[]> {
  const { minLng, minLat, maxLng, maxLat } = bbox;
  const clusterSize = zoom < 10 ? 0.1 : 0.05;
  const details = zoom >= 13;
  // Only the local seed may expand a shared public cell. Never expose
  // mixed groups or derive separate pins from private observations.
  const preview = process.env.NODE_ENV === "development" && !!process.env.DATABASE_URL &&
    ["localhost","127.0.0.1","[::1]"].includes(new URL(process.env.DATABASE_URL).hostname);
  const sampleGroup=sql`bool_and(coalesce(
          cat.created_by in (select id from users where username in ('sample_volunteer_1','sample_volunteer_2'))
          and cat.public_area_label like 'محلهٔ نمونهٔ %', false))`;
  const needsFilter = needs?.length
    ? sql`and cat.needs && array[${sql.join(needs.map((need) => sql`${need}`), sql`, `)}]::cat_need[]`
    : sql``;

  // Generate only candidate public cell keys so the partial public-cell index can serve this query.
  const statement = sql`
    with sizes(size) as (
      values ${sql.join(PUBLIC_CELL_SIZES.map((size) => sql`(${size}::numeric)`), sql`, `)}
    ), horizontal as materialized (
      select size, 'g' || size || ':' || x || ':' as cell_prefix,
        case when size >= ${clusterSize}::numeric then x
          else floor((x + 0.5) * size / ${clusterSize}::numeric)::int end as cluster_x
      from sizes
      cross join lateral generate_series(
        ceil(${minLng}::numeric / size - 0.5)::int,
        floor(${maxLng}::numeric / size - 0.5)::int
      ) x
    ), vertical as materialized (
      select size, y::text as cell_suffix,
        case when size >= ${clusterSize}::numeric then y
          else floor((y + 0.5) * size / ${clusterSize}::numeric)::int end as cluster_y
      from sizes
      cross join lateral generate_series(
        ceil(${minLat}::numeric / size - 0.5)::int,
        floor(${maxLat}::numeric / size - 0.5)::int
      ) y
    ), candidates as (
      select h.cell_prefix || v.cell_suffix as cell_id
        ${details ? sql`` : sql`, greatest(h.size, ${clusterSize}::numeric) as cluster_size, h.cluster_x, v.cluster_y`}
      from horizontal h join vertical v using (size)
    ), grouped as (
      select ${details ? sql`candidate.cell_id` : sql`'g' || candidate.cluster_size || ':' || candidate.cluster_x || ':' || candidate.cluster_y`} as cell_id,
        count(*)::integer as count
        ${preview ? sql`, case when ${sampleGroup}
          then jsonb_agg(jsonb_build_object('id',cat.id,'name',cat.current_name,'needs',cat.needs)
                         order by cat.id) end as sample_members` : sql``}
        ${details ? sql`, min(cat.id::text)::uuid as cat_id` : sql``}
      from candidates candidate
      join cats cat on cat.public_cell_id = candidate.cell_id
      where cat.custody = 'street' and cat.lifecycle = 'active' and cat.last_seen_at is not null and cat.archived_at is null
        ${needsFilter}
        ${preview ? sql`and cat.id not in (${sql.join(demoIds.map(id => sql`${id}::uuid`), sql`, `)})` : sql``}
      group by ${details ? sql`candidate.cell_id` : sql`candidate.cluster_size, candidate.cluster_x, candidate.cluster_y`}
      ${catName ? sql`having (count(*) = 1 ${preview ? sql`or ${sampleGroup}` : sql``}) and bool_or(strpos(
        translate(lower(cat.current_name), 'يىكآ ‌ـ', 'ییکا'),
        translate(lower(${catName}::text), 'يىكآ ‌ـ', 'ییکا')
      ) > 0)` : sql``}
      order by 1
      limit ${MAP_ITEM_LIMIT}
    )
    select grouped.cell_id, grouped.count
      ${preview ? sql`, grouped.sample_members` : sql``}
      ${details ? sql`, cat.id, cat.current_name as name, to_json(cat.needs) as needs,
        to_char(cat.last_seen_at at time zone 'UTC', 'YYYY-MM-DD') as last_seen_day` : sql``}
    from grouped ${details ? sql`left join cats cat on cat.id = grouped.cat_id and grouped.count = 1` : sql``}
    order by grouped.cell_id
  `;
  const rows = await db.transaction(async (tx) => {
    // At map-query cardinalities, per-plan JIT compilation costs more than it saves.
    await tx.execute(sql`set local jit = off`);
    return tx.execute<MapRow>(statement);
  });

  const items = rows.map((row): z.output<typeof PublicMapItem> => {
    const [lng, lat] = publicCellCenter(row.cell_id);
    const center: [number, number] = [Number(lng.toFixed(8)), Number(lat.toFixed(8))];
    if (!row.id || !row.last_seen_day) return {
      kind: "cluster", cellId: row.cell_id, center, count: row.count,
      ...(row.sample_members?.length === row.count ? {sampleMembers:row.sample_members} : {}),
    };
    return {
      kind: "cat",
      id: row.id,
      name: row.name,
      center,
      needs: row.needs ?? [],
      lastSeenAt: row.last_seen_day + "T00:00:00Z",
      thumbnailUrl: null,
    };
  });

  const [lng, lat] = simaDemoCenter;
  if (preview && lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat) {
    const members = await db.select({ id: cats.id, name: cats.currentName, needs: cats.needs })
      .from(cats).where(and(inArray(cats.id, demoIds), eq(cats.custody, "street"),
        eq(cats.lifecycle, "active"), eq(cats.publicAreaLabel, "محلهٔ نمونهٔ سیمای ایران")))
      .orderBy(cats.id);
    const filtered = members.filter(member => (!needs?.length || needs.some(need => member.needs.includes(need))) &&
      (!catName || member.name?.includes(catName)));
    if (filtered.length) items.unshift({
      kind: "cluster", cellId: "demo-sima-iran", center: simaDemoCenter, count: filtered.length, sampleMembers: filtered,
    });
  }
  return items;
}

export function createMapHandler(getDb: () => Db) {
  return withApi(async (request, ctx) => {
    const query = parseQuery(request, MapQuery);
    return ok(ctx, await readPublicMap(getDb(), query));
  });
}
