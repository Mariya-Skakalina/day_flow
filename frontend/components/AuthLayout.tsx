export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="brand">dayflow.</div>
        <div className="story-copy">
          <h1>День в твоём ритме.</h1>
          <p>Собирайте планы, мысли и маленькие привычки в одном спокойном пространстве — без лишнего шума.</p>
        </div>
      </section>
      <section className="auth-panel">{children}</section>
    </main>
  );
}
