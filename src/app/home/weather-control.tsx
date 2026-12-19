"use client";

import { createContext, useContext, useEffect, useReducer, useRef, useState, type ReactNode, type FormEvent } from "react";
import { cities, findPlaces, loadWeather, normalizeCity, type Place, type Weather } from "./weather-data";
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

type State = { value?: Weather;  busy: boolean; error?: string };
type Intent = { type: "start" } | { type: "done"; value: Weather }  | { type: "error"; error: string };

function reduce(state: State, action: Intent): State {
  switch (action.type) {
    case "start": return { ...state, busy: true, error: undefined };
    case "done": return { value: action.value, busy: false };
    case "error": return { ...state, busy: false, error: action.error };
  }
}

export function WeatherControl() {
  const [state, dispatch] = useReducer(reduce, { busy: false });
  const tehran = useTehranWeather();
  const current = state.value ?? tehran;
  const temperature = current?.temperature.toLocaleString("fa-IR");

  const panel = useRef<HTMLDetailsElement>(null);
  const cityInput = useRef<HTMLInputElement>(null);
  const [city,setCity] = useState("");
  const [selected, setSelected] = useState<Place>();
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [search, setSearch] = useState<{ query: string; places: Place[]; notice?: string }>();
  const name=city.trim();
  const query = normalizeCity(name);
  const localMatches = cities.filter((place) =>
    [place.name, ...place.aliases].some((alias) => normalizeCity(alias).includes(query)));
  const matchingSearch = search?.query === query ? search : undefined;
  const chosen = selected ?? localMatches.find((place) =>
    [place.name, ...place.aliases].some((alias) => normalizeCity(alias) === query));
  const options = localMatches.length ? localMatches : matchingSearch?.places ?? [];
  useEffect(()=>{
    function outside(event:Event){
      if(panel.current && !panel.current.contains(event.target as Node)) panel.current.open=false;
    }
    function escape(event:KeyboardEvent){
      if(event.key==="Escape" && panel.current?.open){
        panel.current.open=false;
        panel.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    document.addEventListener("keydown",escape,true);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
      document.removeEventListener("keydown",escape,true);
    };
  },[]);
  useEffect(()=>{
    if(!suggestionsOpen || name.length < 2 || localMatches.length) return;
    let active=true;
    const timer=setTimeout(async()=>{
      try{
        const places=await findPlaces(name);
        if(active){
          setSearch({ query, places, notice: places.length ? undefined : "شهری پیدا نشد." });
        }
      }catch{if(active)setSearch({ query, places: [], notice: "جست‌وجوی آنلاین در دسترس نیست." });}
    },350);
    return ()=>{active=false;clearTimeout(timer);};
  },[name, query, localMatches.length, suggestionsOpen]);

  async function forecast(place: Parameters<typeof loadWeather>[0]) {
    dispatch({ type: "start" });
    try { dispatch({ type: "done", value: await loadWeather(place) }); if(panel.current)panel.current.open=false; }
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
    if(chosen) {
      selectCity(chosen);
      void forecast(chosen);
    }
  }

  function selectCity(place: Place) {
    setCity(place.name);
    setSelected(place);
    cityInput.current?.focus();
    setSuggestionsOpen(false);
  }

  return <details ref={panel} className={styles.weather} onToggle={(event) => {
    if (!event.currentTarget.open) setSuggestionsOpen(false);
  }}>
    <summary className={styles.quiet} aria-label={current ? "تنظیم محل هواشناسی، "+current.place+"، "+current.description+"، "+temperature+" درجهٔ سانتی‌گراد" : "تنظیم محل هواشناسی"}>
      <WeatherIcon icon={current?.icon}/>
      <bdi dir="ltr">{temperature??"–"}°C</bdi>
    </summary>
    <div className={styles.weatherPanel}>
      <form onSubmit={manual}>
        <div className={styles.cityRow}>
          <label htmlFor="weather-city">انتخاب شهر</label>
          <button type="button" aria-label="استفاده از موقعیت من" title="استفاده از موقعیت من" disabled={state.busy} onClick={gps}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>
              <path d="M12 1v3.5M12 19.5V23M1 12h3.5M19.5 12H23"/>
            </svg>
          </button>
        </div>
        <div className={styles.weatherSearch}>
          <input ref={cityInput} id="weather-city" type="search" dir="auto" placeholder="نام شهر را بنویسید" autoComplete="off"
            maxLength={80} value={city} disabled={state.busy}
            onFocus={() => setSuggestionsOpen(true)} onClick={() => setSuggestionsOpen(true)} onChange={event => {
              setCity(event.target.value);
              setSelected(undefined);
              setSuggestionsOpen(true);
            }}/>
          {suggestionsOpen && options.length > 0 && <ul className={styles.weatherPlaces} aria-label="پیشنهاد شهرها">
            {options.map(place => <li key={`${place.name}-${place.latitude}-${place.longitude}`}>
              <button type="button" onClick={() => selectCity(place)} disabled={state.busy}>{place.name}</button>
            </li>)}
          </ul>}
        </div>
        {suggestionsOpen && !options.length && matchingSearch?.notice && <small role="status">{matchingSearch.notice}</small>}
        {state.error && <small role="alert">{state.error}</small>}
        <button type="submit" className={styles.button} disabled={state.busy||!chosen}>{state.busy?"در حال دریافت…":"نمایش هوا"}</button>
      </form>
    </div>
  </details>;
}
