"use client";

import { createContext, useContext, useState } from "react";

import { api, errorMessage } from "@/lib/api";

export type MarkerStyle = "square"|"circle"|"heart"|"star"|"flower"|"leaf"|"sun"|"moon"|"butterfly"|"snowflake"|"cloud";
export type MarkerPreference = MarkerStyle|"random_daily";
export type Appearance = { completion_marker_style:MarkerPreference; resolved_marker_style:MarkerStyle; resolved_marker_color:string; local_date:string };

export const markerOptions:{value:MarkerPreference;label:string}[] = [
  {value:"square",label:"Квадрат"},{value:"circle",label:"Круг"},{value:"heart",label:"Сердечко"},{value:"star",label:"Звёздочка"},
  {value:"flower",label:"Цветочек"},{value:"leaf",label:"Листочек"},{value:"sun",label:"Солнышко"},{value:"moon",label:"Полумесяц"},
  {value:"butterfly",label:"Бабочка"},{value:"snowflake",label:"Снежинка"},{value:"cloud",label:"Облачко"},{value:"random_daily",label:"Случайный стиль дня"},
];

const AppearanceContext=createContext<{appearance:Appearance;setAppearance:(value:Appearance)=>void}|null>(null);
export function AppearanceProvider({appearance,children}:{appearance:Appearance;children:React.ReactNode}){const [value,setValue]=useState(appearance);return <AppearanceContext.Provider value={{appearance:value,setAppearance:setValue}}>{children}</AppearanceContext.Provider>}
export function useAppearance(){const value=useContext(AppearanceContext);if(!value)throw new Error("AppearanceProvider is missing");return value}

function shape(style:MarkerStyle,checked:boolean,color:string){
  const common={fill:checked?color:"transparent",stroke:color,strokeWidth:1.8,strokeLinecap:"round" as const,strokeLinejoin:"round" as const};
  switch(style){
    case "circle":return <circle cx="12" cy="12" r="8.5" {...common}/>;
    case "heart":return <path d="M12 20S4 15.1 4 9.5C4 5.8 8.6 4.4 12 8c3.4-3.6 8-2.2 8 1.5 0 5.6-8 10.5-8 10.5Z" {...common}/>;
    case "star":return <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" {...common}/>;
    case "flower":return <><path d="M12 10c-4-6-8-1.5-4 2-5 1.5-2 7 2 3-1 5 5 5 4 0 5.5-4 2-6 5-3 1-8-4-5 1-5-5-7-5-2Z" {...common}/><circle cx="12" cy="12" r="2.2" fill={checked?"white":color}/></>;
    case "leaf":return <path d="M20 4C10 4 5 8 5 15c0 3 2 5 5 5 7 0 10-7 10-16ZM5 20c2-5 6-8 11-11" {...common}/>;
    case "sun":return <><circle cx="12" cy="12" r="5" {...common}/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round"/></>;
    case "moon":return <path d="M18.5 16.5A8.5 8.5 0 0 1 9 3.5 8.5 8.5 0 1 0 18.5 16.5Z" {...common}/>;
    case "butterfly":return <><path d="M11 11C8 4 3 4 4 9c.4 2 2.4 3.2 5.5 3.5C5 13 4 17 6 19c2 2 4.5-1 5-5Z" {...common}/><path d="M13 11c3-7 8-7 7-2-.4 2-2.4 3.2-5.5 3.5C19 13 20 17 18 19c-2 2-4.5-1-5-5Z" {...common}/><path d="M12 9v8" stroke={color} strokeWidth="1.8"/></>;
    case "snowflake":return <><circle cx="12" cy="12" r="9" fill={checked?color:"transparent"} opacity={checked ? 0.18 : 0}/><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 5.5 12 8l2.5-2.5M9.5 18.5 12 16l2.5 2.5" fill="none" stroke={color} strokeWidth={checked?2.4:1.8} strokeLinecap="round"/></>;
    case "cloud":return <path d="M7 19h10a4 4 0 0 0 .8-7.9A6 6 0 0 0 6.4 9.5 4.8 4.8 0 0 0 7 19Z" {...common}/>;
    default:return <rect x="4" y="4" width="16" height="16" rx="3.5" {...common}/>;
  }
}

export function CompletionMark({checked=false,style,color,className=""}:{checked?:boolean;style?:MarkerStyle;color?:string;className?:string}){
  const context=useContext(AppearanceContext);const resolved=style??context?.appearance.resolved_marker_style??"square";const tone=color??context?.appearance.resolved_marker_color??"#789652";
  return <svg className={`completion-mark ${className}`} viewBox="0 0 24 24" aria-hidden="true">{shape(resolved,checked,tone)}{checked&&<path d="m8 12.2 2.5 2.5 5.7-6" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>}</svg>;
}

export function SettingsModal({onClose}:{onClose:()=>void}){
  const {appearance,setAppearance}=useAppearance();const [selected,setSelected]=useState<MarkerPreference>(appearance.completion_marker_style);const [previewChecked,setPreviewChecked]=useState(false);const [saving,setSaving]=useState(false);const [error,setError]=useState("");
  const previewStyle:MarkerStyle=selected==="random_daily"?appearance.resolved_marker_style:selected;
  async function save(){setSaving(true);setError("");try{const updated=await api<Appearance>("/api/auth/appearance/",{method:"PATCH",body:JSON.stringify({completion_marker_style:selected,local_date:appearance.local_date})});setAppearance(updated);onClose()}catch(caught){setError(errorMessage(caught))}finally{setSaving(false)}}
  return <div className="settings-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}><section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title"><header><div><span>Настройки DayFlow</span><h2 id="settings-title">Внешний вид</h2></div><button onClick={onClose} aria-label="Закрыть настройки">×</button></header><div className="settings-content"><p>Форма отметки выполнения</p><button className="marker-preview" type="button" aria-pressed={previewChecked} onClick={()=>setPreviewChecked(value=>!value)}><CompletionMark checked={previewChecked} style={previewStyle}/><span><b>Предпросмотр</b><small>Нажмите, чтобы изменить состояние</small></span></button><div className="marker-options" role="radiogroup" aria-label="Форма отметки выполнения">{markerOptions.map(option=><button type="button" role="radio" aria-checked={selected===option.value} className={selected===option.value?"is-selected":""} key={option.value} onClick={()=>setSelected(option.value)}><CompletionMark style={option.value==="random_daily"?appearance.resolved_marker_style:option.value}/><span>{option.label}</span></button>)}</div>{selected==="random_daily"&&<p className="settings-hint">DayFlow выбирает одну форму на весь день и не повторяет вчерашнюю.</p>}{error&&<p className="settings-error" role="alert">{error}</p>}</div><footer><button onClick={onClose}>Отмена</button><button disabled={saving} onClick={save}>{saving?"Сохраняем…":"Сохранить"}</button></footer></section></div>;
}
