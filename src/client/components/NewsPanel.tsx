// The News button on the office floor and its panel: the same verified Robinhood Chain headlines and
// breaking alerts the lobby screen shows, from our partner Paparazzi, each with a link to the story.
import { useEffect, useState } from "react";
import { ago, NEWS_HOME, type LobbyNews } from "../../shared/news";

export function NewsPill({ news }: { news: LobbyNews }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button type="button" className="news-pill" onClick={() => setOpen(true)} title="Verified Robinhood Chain news from our partner Paparazzi (also on the lobby screen)">
        {news.breaking.length > 0 && <span className="np-dot" aria-hidden="true" />}
        News
      </button>
      {open && (
        <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <section className="card modal news-modal" role="dialog" aria-modal="true" aria-label="Robinhood Chain news">
            <header className="modal-head">
              <div>
                <h2>Robinhood Chain news</h2>
                <p className="muted small">Verified stories from our partner newsroom Paparazzi. The lobby screen shows them too.</p>
              </div>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}>
                ×
              </button>
            </header>
            <div className="modal-body">
              {news.breaking.length > 0 && (
                <>
                  <h3 className="section-title">Breaking</h3>
                  <ul className="news-list">
                    {news.breaking.map((b) => (
                      <li key={b.id}>
                        {b.url ? (
                          <a href={b.url} target="_blank" rel="noopener noreferrer">
                            {b.title}
                          </a>
                        ) : (
                          <b>{b.title}</b>
                        )}
                        <span className="muted small">
                          {ago(b.at)}
                          {b.body ? ` · ${b.body}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h3 className="section-title">Latest</h3>
              <ul className="news-list">
                {news.stories.map((s) => (
                  <li key={s.id}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.headline}
                    </a>
                    <span className="muted small">
                      {ago(s.publishedAt)}
                      {s.trust != null ? ` · trust ${s.trust}/100` : ""} · {s.sources} source{s.sources === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="muted small">
                News via{" "}
                <a href={NEWS_HOME} target="_blank" rel="noopener noreferrer">
                  Paparazzi
                </a>
                , read every few minutes. News and facts only, never a buy or sell signal. Ask Onchain Desk about any token for the stories that name it.
              </p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
