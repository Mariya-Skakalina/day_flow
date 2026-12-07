import type { MetadataRoute } from "next";

export default function manifest():MetadataRoute.Manifest{
  return {
    name:"DayFlow",
    short_name:"DayFlow",
    description:"DayFlow — личный ритм дня.",
    id:"/",
    start_url:"/my-day",
    scope:"/",
    display:"standalone",
    background_color:"#fffaf4",
    theme_color:"#748950",
    lang:"ru",
    icons:[
      {src:"/icons/dayflow-v2-192.png",sizes:"192x192",type:"image/png",purpose:"any"},
      {src:"/icons/dayflow-v2-512.png",sizes:"512x512",type:"image/png",purpose:"any"},
    ],
  };
}
