"use client";

import { createContext, useContext, useEffect, useReducer, useRef, useState, type ReactNode, type FormEvent } from "react";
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
  const [city,setCity] = useState("");
  const [matches,setMatches] = useState<Place[]>([]);
  const [notice,setNotice] = useState("");
  const name=city.trim();
  const options=[...cities,...matches];
  const chosen=options.find(p=>p.name===name);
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
    if(name.length<2 || chosen)return;
    let active=true;
    const timer=setTimeout(async()=>{
      try{
        const places=await findPlaces(name);
        if(active){
          setMatches(places);
          setNotice(places.length?"":"شهری پیدا نشد.");
        }
      }catch{if(active)setNotice("جست‌وجوی آنلاین در دسترس نیست.");}
    },350);
    return ()=>{active=false;clearTimeout(timer);};
  },[name,chosen]);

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
    if(chosen) void forecast(chosen);
  }

  return <details ref={panel} className={styles.weather}>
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
        <input id="weather-city" type="search" list="weather-cities" placeholder="نام شهر را بنویسید" autoComplete="off"
            maxLength={80} value={city} disabled={state.busy} onChange={e=>{
              const value=e.target.value;
              setCity(value);
              setMatches(options.filter(p=>p.name===value && !cities.includes(p)));
              setNotice("");
            }}/>
        <datalist id="weather-cities">{options.map(p=><option key={p.name+p.latitude+p.longitude} value={p.name}/>)}</datalist>
        {notice && <small role="status">{notice}</small>}
        {state.error && <small role="alert">{state.error}</small>}
        <button type="submit" className={styles.button} disabled={state.busy||!chosen}>{state.busy?"در حال دریافت…":"نمایش هوا"}</button>
      </form>
    </div>
  </details>;
}
