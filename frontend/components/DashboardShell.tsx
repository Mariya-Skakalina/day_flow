"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Appearance, AppearanceProvider, SettingsModal } from "@/components/CompletionStyle";
import { api } from "@/lib/api";

type User = { username: string; email: string; first_name: string; status: string; completion_marker_style?:Appearance["completion_marker_style"] };

function localDateKey(){const date=new Date();return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`}

const navigation = [
  { label: "Мой день", href: "/my-day", icon: "home" },
  { label: "Цели", href: "/goals", icon: "target" },
  { label: "Календарь", href: "/calendar", icon: "calendar" },
  { label: "Заметки", href: "/notes", icon: "notes" },
  { label: "Покупки", href: "/shopping", icon: "cart" },
  { label: "Карточки", href: "/flashcards", icon: "cards" },
  { label: "Отдых", href: "/leisure", icon: "leisure" },
  { label: "Статистика", href: "/statistics", icon: "statistics" }
] as const;

function NavIcon({ name }: { name: (typeof navigation)[number]["icon"] }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths = {
    home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/></>,
    target: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="m14 10 6-6M16 4h4v4"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></>,
    notes: <><path d="M5 3h11l3 3v15H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/></>,
    cart: <><circle cx="9.5" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M3 4h2.2l2.3 12h10.3L20 8H6"/></>,
    library: <><path d="m4 6 8-4 8 4-8 4zM4 11l8 4 8-4M4 16l8 4 8-4"/></>,
    cards: <><rect x="3" y="6" width="15" height="14" rx="2"/><path d="m7 6 1-3h13v14l-3 1M7 11h7M7 15h5"/></>,
    leisure: <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="m8 2 4 3 4-3M8 10l3 2-3 2zM15 10h3M15 14h3"/></>,
    statistics: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>
  };
  return <svg {...common} aria-hidden="true">{paths[name]}</svg>;
}

function Brand() {
  return <span className="app-brand"><span className="brand-mark" aria-hidden="true"><Image src="/icons/dayflow-v2-192.png" alt="" width={192} height={192} /></span><span>DayFlow</span></span>;
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [appearance,setAppearance]=useState<Appearance|null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;
    api<User>("/api/auth/me/")
      .then((currentUser) => {
        if (!active) return;
        if (currentUser.status !== "approved") {
          router.replace("/waiting");
          return;
        }
        setUser(currentUser);
        const date=localDateKey();
        const fallback:Appearance={completion_marker_style:currentUser.completion_marker_style??"square",resolved_marker_style:"square",resolved_marker_color:"#789652",local_date:date};
        Promise.resolve(api<Appearance>(`/api/auth/appearance/?date=${date}`)).then(value=>{
          if(active)setAppearance(value?.resolved_marker_style?value:fallback);
        }).catch(()=>{
          if(active)setAppearance(fallback);
        });
      })
      .catch(() => {
        if (active) router.replace("/login");
      });
    return () => { active = false; };
  }, [router]);

  useEffect(()=>{
    if(!appearance)return;
    const now=new Date();const next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,0,0,1);
    const timer=window.setTimeout(()=>{const date=localDateKey();Promise.resolve(api<Appearance>(`/api/auth/appearance/?date=${date}`)).then(value=>{if(value?.resolved_marker_style)setAppearance(value)}).catch(()=>undefined)},next.getTime()-now.getTime());
    return()=>clearTimeout(timer);
  },[appearance]);

  async function logout() {
    setLogoutError("");
    try {
      await api("/api/auth/logout/", { method: "POST", body: "{}" });
      router.replace("/login");
    } catch {
      setLogoutError("Не удалось выйти. Повторите попытку.");
    }
  }

  if (!user || !appearance) return <div className="loading-screen">Открываем DayFlow…</div>;

  const displayName = user.first_name || user.username;
  const initial = displayName.trim().slice(0, 1).toLocaleUpperCase("ru-RU");

  return <AppearanceProvider appearance={appearance}>
    <div className="app-frame">
      <button className={`sidebar-backdrop ${menuOpen ? "is-visible" : ""}`} aria-label="Закрыть меню" onClick={() => setMenuOpen(false)} />
      <aside className={`app-sidebar ${menuOpen ? "is-open" : ""}`}>
        <div className="sidebar-brand-row"><Brand/><button className="menu-close" type="button" aria-label="Закрыть меню" onClick={() => setMenuOpen(false)}>×</button></div>
        <nav className="app-nav" aria-label="Разделы DayFlow">
          {navigation.map((item) => {
            const active = pathname === item.href;
            return <Link key={item.href} className={`app-nav-item ${active ? "is-active" : ""}`} href={item.href} aria-current={active ? "page" : undefined} onClick={() => setMenuOpen(false)}><NavIcon name={item.icon}/><span>{item.label}</span></Link>;
          })}
        </nav>
        <div className="sidebar-user">
          <span className="user-avatar" aria-hidden="true">{initial}</span>
          <div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>
          <button className="settings-icon" type="button" onClick={()=>setSettingsOpen(true)} aria-label="Открыть настройки"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6 1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg></button>
          <button className="logout-icon" type="button" onClick={logout} aria-label="Выйти из аккаунта">↗</button>
          {logoutError && <p className="sidebar-error" role="alert">{logoutError}</p>}
        </div>
      </aside>
      <div className="app-workspace">
        <header className="mobile-appbar"><button className="menu-open" type="button" aria-label="Открыть меню" onClick={() => setMenuOpen(true)}>☰</button><Brand/><span className="user-avatar small" aria-label={`Пользователь: ${displayName}`}>{initial}</span></header>
        <main className="app-content" id="main-content">{children}</main>
      </div>
      {settingsOpen&&<SettingsModal onClose={()=>setSettingsOpen(false)}/>} 
    </div>
  </AppearanceProvider>;
}
