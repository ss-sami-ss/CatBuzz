"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { PetPassport, type Pet } from "@/shared/contracts/pets";
import { api, message, write } from "../caregivers/data";
import styles from "./account.module.css";

const petAges = { unknown: "سن نامشخص", kitten: "بچه‌گربه", young: "جوان", adult: "بالغ", senior: "سالمند" };
const petSexes = { unknown: "جنسیت نامشخص", female: "ماده", male: "نر" };

export function PetPassports() {
  const [pets, setPets] = useState<Pet[]>();
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void api<Pet[]>("me/pets", { signal: controller.signal }).then(setPets, cause => {
      if (!controller.signal.aborted) setError(message(cause));
    });
    return () => controller.abort();
  }, [attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const input = PetPassport.safeParse(Object.fromEntries(fields));
    if (!input.success) {
      setError("نام و مشخصات گربه را بررسی کنید.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const pet = await api<Pet>("me/pets", write("POST", input.data));
      setPets(current => [...(current ?? []), pet]);
      form.reset();
      setNotice("شناسنامهٔ گربه ثبت شد.");
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  return <form className={styles.panel} aria-label="شناسنامهٔ گربه‌های خانگی" aria-busy={busy} onSubmit={save}>
    <h2>شناسنامهٔ گربه‌های خانگی</h2>
    {!pets && !error && <p role="status">در حال دریافت شناسنامه‌ها…</p>}
    {pets?.length === 0 && <p>هنوز گربهٔ خانگی ثبت نکرده‌اید.</p>}
    {!!pets?.length && <ul>{pets.map(pet => <li key={pet.id}>
      <strong>{pet.name}</strong> · {petAges[pet.age]} · {petSexes[pet.sex]}{pet.markings && ` · ${pet.markings}`}
    </li>)}</ul>}
    {error && <p role="alert">{error}</p>}
    {error && !pets && <Button variant="secondary" onClick={() => { setError(""); retry(current => current + 1); }}>تلاش دوباره</Button>}
    {notice && <p role="status">{notice}</p>}
    <TextField name="name" label="نام گربهٔ خانگی" required maxLength={80} />
    <div className={styles.fieldPair}>
      <label className={styles.choice}>جنسیت<select name="sex">
        <option value="unknown">نامشخص</option><option value="female">ماده</option><option value="male">نر</option>
      </select></label>
      <label className={styles.choice}>سن تقریبی<select name="age">
        <option value="unknown">نامشخص</option><option value="kitten">بچه‌گربه</option>
        <option value="young">جوان</option><option value="adult">بالغ</option><option value="senior">سالمند</option>
      </select></label>
    </div>
    <TextField name="markings" label="رنگ و نشانه‌ها" maxLength={200} />
    <Button type="submit" disabled={busy || !pets}>ثبت شناسنامهٔ خانگی</Button>
  </form>;
}
