type PanelTone = "paper" | "lilac" | "olive" | "peach";

export function PageHeader({ eyebrow, title, description, aside }: { eyebrow: string; title: string; description: string; aside?: React.ReactNode }) {
  return <header className="section-header"><div><span className="section-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{aside}</header>;
}

export function Panel({ title, description, tone = "paper", children, className = "" }: { title: string; description?: string; tone?: PanelTone; children: React.ReactNode; className?: string }) {
  return <section className={`workspace-panel tone-${tone} ${className}`}><div className="panel-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div></div>{children}</section>;
}

export function EmptyState({ title, description, compact = false }: { title: string; description: string; compact?: boolean }) {
  return <div className={`empty-state ${compact ? "compact" : ""}`}><span className="empty-mark" aria-hidden="true">✦</span><strong>{title}</strong><p>{description}</p></div>;
}

export function SectionTag({ children }: { children: React.ReactNode }) {
  return <span className="section-tag">{children}</span>;
}

export function PlaceholderMetric({ label, hint }: { label: string; hint: string }) {
  return <div className="placeholder-metric"><span>{label}</span><strong>—</strong><small>{hint}</small></div>;
}

export function StructureList({ items }: { items: string[] }) {
  return <ul className="structure-list">{items.map((item) => <li key={item}><span aria-hidden="true"/><strong>{item}</strong><small>Пока пусто</small></li>)}</ul>;
}
