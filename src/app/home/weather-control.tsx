"use client";

import { createContext, useContext, useEffect, useReducer, useState, type ReactNode, type FormEvent } from "react";
import { cities, findPlaces, loadWeather, type Place, type Weather } from "./weather-data";
import styles from "./landing.module.css";

const TehranWeather = createContext<Weather | null | undefined>(undefined);

export function LiveWeather({children}:{children:ReactNode}) {
  const [weather,setWeather] = useState<Weather | null>();
  useEffect(()=>{
    let active=true;
    async function refresh(){
      const next=await loadWeather(cities[0]!).catch(()=>null);
      if(active)setWeather(next);
    }
    void refresh();
    const timer=setInterval(refresh,900000);
    return ()=>{active=false; clearInterval(timer);};
  },[]);
  return <TehranWeather.Provider value={weather}>{children}</TehranWeather.Provider>;
}

export function useTehranWeather(){return useContext(TehranWeather);}

export function WeatherIcon({icon}:{icon?:string}){
  return <span aria-hidden="true" className={styles.weatherIcon} data-condition={icon??"unknown"}>
    {icon?<><span className={styles.weatherDisc}/><span className={styles.weatherCloud}/>
      <span className={styles.weatherPrecipitation}/></>:<span>…</span>}
  </span>;
}

type State = { value?: Weather; places?: Place[]; busy: boolean; error?: string };
type Intent = { type: "start" } | { type: "done"; value: Weather } | { type: "places"; places: Place[] } | { type: "error"; error: string };

function reduce(state: State, action: Intent): State {
  switch (action.type) {
    case "start": return { ...state, busy: true, error: undefined };
    case "done": return { value: action.value, busy: false };
    case "places": return { ...state, places: action.places, busy: false };
    case "error": return { ...state, busy: false, error: action.error };
  }
}

export function WeatherControl() {
  const [state, dispatch] = useReducer(reduce, { busy: false });
  const tehran = useTehranWeather();
  const current = state.value ?? tehran;
  const temperature = current?.temperature.toLocaleString("fa-IR");

  async function forecast(place: Parameters<typeof loadWeather>[0]) {
    dispatch({ type: "start" });
    try { dispatch({ type: "done", value: await loadWeather(place) }); }
    catch { dispatch({ type: "error", error: "دریافت وضعیت هوا ممکن نشد. دوباره تلاش کنید." }); }
  }

  function gps() {
    dispatch({ type: "start" });
    const unavailable = () => dispatch({ type: "error", error: "موقعیت در دسترس نیست. شهر را دستی انتخاب کنید." });
    if (!navigator.geolocation) return unavailable();
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      void forecast({ name: "موقعیت تقریبی شما", latitude: coords.latitude, longitude: coords.longitude });
    }, unavailable, { timeout: 8000, maximumAge: 300000 });
  }

  function manual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const place = cities[Number(new FormData(event.currentTarget).get("city"))];
    if (place) void forecast(place);
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("place") ?? "").trim();
    if (name.length < 2) return;
    dispatch({ type: "start" });
    try { dispatch({ type: "places", places: await findPlaces(name) }); }
    catch { dispatch({ type: "error", error: "جست‌وجوی شهر در دسترس نیست. موقعیت دستگاه یا فهرست شهرها را امتحان کنید." }); }
  }

  return <details className={styles.weather}>
    <summary className={styles.quiet} aria-label={current ? "تنظیم محل هواشناسی، "+current.place+"، "+current.description+"، "+temperature+" درجهٔ سانتی‌گراد" : "تنظیم محل هواشناسی"}>
      <WeatherIcon icon={current?.icon}/>
      <bdi dir="ltr">{temperature??"–"}°C</bdi>
    </summary>
    <div className={styles.weatherPanel}>
      <button type="button" className={styles.quiet} disabled={state.busy} onClick={gps}>استفاده از موقعیت من</button>
      <form onSubmit={manual}>
        <label>انتخاب شهر<select name="city" defaultValue="" required>
          <option value="" disabled>شهر را انتخاب کنید</option>
          {cities.map((city, index) => <option value={index} key={city.name}>{city.name}</option>)}
        </select></label>
        <button type="submit" className={styles.button} disabled={state.busy}>نمایش هوا</button>
      </form>
      <form onSubmit={search}>
        <label>جست‌وجوی شهر دیگر<input type="search" name="place" minLength={2} maxLength={60} required /></label>
        <button type="submit" className={styles.quiet} disabled={state.busy}>جست‌وجو</button>
      </form>
      {state.places && (state.places.length ? <ul className={styles.weatherPlaces}>
        {state.places.map((place) => <li key={`${place.latitude},${place.longitude}`}>
          <button type="button" className={styles.quiet} disabled={state.busy} onClick={() => void forecast(place)}>{place.name}</button>
        </li>)}
      </ul> : <p role="status">شهری پیدا نشد.</p>)}
      {state.busy && <p role="status">در حال دریافت وضعیت هوا…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {!current && tehran===null && !state.error && <p>هوای تهران فعلاً در دسترس نیست.</p>}
      {current && <p role="status">{current.place}، {current.description}، {temperature} درجهٔ سانتی‌گراد</p>}
      <a href="https://open-meteo.com/">داده‌های Open-Meteo</a>
    </div>
  </details>;
}
