import { sql, type SQL } from "drizzle-orm";

/** Half-open local dates in Tehran. A dated closure overrides all opening rules. */
export function availableFor(profileId: string | SQL, from: string, to: string) {
  const matches = sql`(a.from_date <= day::date and a.to_date > day::date)
    or (jsonb_typeof(a.weekly_pattern) = 'array' and a.weekly_pattern @> jsonb_build_array(extract(isodow from day)::int))`;
  return sql`not exists (
    select 1 from generate_series(${from}::date::timestamp, (${to}::date - 1)::timestamp, '1 day') as day
    where not exists (select 1 from caregiver_availability a where a.profile_id = ${profileId}::uuid
        and not a.is_closed and (${matches}))
      or exists (select 1 from caregiver_availability a where a.profile_id = ${profileId}::uuid
        and a.is_closed and (${matches}))
  )`;
}
