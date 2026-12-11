// Podcast Studio's kit: the episode (a player with chapters you can jump to, and its page, show and feed),
// Bea's three clips for social posts (made here in the browser from the episode), putting the show on Apple
// Podcasts and Spotify (the name and email they need go in the feed), the script, and the kit as a ZIP. The
// show's key, kept in this browser, lets the visitor edit or delete the show and its episodes.
import { useEffect, useMemo, useRef, useState } from "react";
import { clock, PODCAST_CATEGORIES, scriptMarkdown, type PodcastCategory } from "../../shared/podcast";
import { api, ApiFailure } from "../api";
import { paint } from "../images/pablo";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { canRecordClips, clipLines, loadEpisode, podcastZip, renderClip, slice } from "../podcast/media";
import { showsUi, useShows } from "../podcast/shows";
import { actions, type Result, type ResultExtra } from "../store";

type Podcast = Extract<ResultExtra, { kind: "podcast" }>;
const TABS = ["Listen", "Clips", "Apple & Spotify", "Script", "Kit"] as const;
type Tab = (typeof TABS)[number];

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    actions.toast(done);
  } catch {
    actions.toast("Select the text and copy it.");
  }
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "episode";

export function PodcastExtras({ r, ex }: { r: Result; ex: Podcast }) {
  const [tab, setTab] = useState<Tab>("Listen");
  const kit = ex.kit, pub = kit.published;
  const key = useShows((s) => (kit.show.id ? s.shows.find((x) => x.id === kit.show.id)?.key : undefined));
  const [cover, setCover] = useState(pub?.cover ?? false);
  const [clips, setClips] = useState<{ name: string; url: string; blob: Blob }[]>([]);
  if (!pub) return <p className="muted small">This episode wasn't published. Ask Podcast Studio for it again.</p>;
  return (
    <div className="doc-extras finance-extras podcast-extras">
      <div className="fin-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Clips" && clips.length > 0 && <i className="lgl-count">{clips.length}</i>}
          </button>
        ))}
      </div>
      {tab === "Listen" && <ListenTab ex={ex} cover={cover} showKey={key} onCover={() => setCover(true)} />}
      {tab === "Clips" && <ClipsTab ex={ex} cover={cover} clips={clips} setClips={setClips} />}
      {tab === "Apple & Spotify" && <SubmitTab ex={ex} showKey={key} cover={cover} />}
      {tab === "Script" && <article className="markdown pod-script" dangerouslySetInnerHTML={{ __html: renderMarkdown(scriptMarkdown(kit.plan)) }} />}
      {tab === "Kit" && <KitTab r={r} ex={ex} cover={cover} clips={clips} showKey={key} />}
    </div>
  );
}

function ListenTab({ ex, cover, showKey, onCover }: { ex: Podcast; cover: boolean; showKey?: string; onCover: () => void }) {
  const kit = ex.kit, pub = kit.published!;
  const audio = useRef<HTMLAudioElement>(null);
  const [busy, setBusy] = useState(false);
  const [bust, setBust] = useState(0);
  const coverUrl = `${pub.show}/cover.jpg${bust ? `?v=${bust}` : ""}`;
  const paintCover = async () => {
    if (!showKey || !kit.show.id) return actions.toast("Only the browser that made this show can change its cover.");
    setBusy(true);
    try {
      const prompt = kit.plan.cover.prompt || `A bold, simple podcast cover illustration that reads at thumbnail size, warm colours, the title "${kit.show.title}" in big clean letters, no people, no logos, no other text.`;
      const out = await paint(prompt, "cover", "high");
      if (!out.ok) return actions.toast(out.message);
      if (!out.image.sig) return actions.toast("Bea couldn't sign that cover. Try again.");
      await api.podcastCover({ id: kit.show.id, key: showKey, cover: { dataUrl: out.image.dataUrl, sig: out.image.sig } });
      onCover();
      setBust(Date.now());
      actions.toast("The cover is on the show and its feed.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pod-listen">
      <div className="pod-head">
        {cover ? <img className="pod-cover" src={coverUrl} alt={`${kit.show.title} cover`} /> : <div className="pod-cover pod-nocover">{kit.show.title}</div>}
        <div>
          <p className="muted small">{kit.show.title} · Episode {pub.n} · {clock(pub.seconds)}</p>
          <h4>{kit.plan.episode.title}</h4>
          {kit.plan.episode.idea && <p className="small">{kit.plan.episode.idea}</p>}
          <p className="small pod-links">
            <a href={pub.page} target="_blank" rel="noopener">Episode page</a> · <a href={pub.show} target="_blank" rel="noopener">The show</a> · <a href={pub.audio} download>MP3</a>
          </p>
        </div>
      </div>
      <audio ref={audio} controls preload="metadata" src={pub.audio} className="pod-audio" />
      {pub.chapters.length > 1 && (
        <ol className="pod-chapters">
          {pub.chapters.map((c) => (
            <li key={c.t}>
              <button type="button" className="link" onClick={() => { if (audio.current) { audio.current.currentTime = c.t; void audio.current.play(); } }}>
                <b>{clock(c.t)}</b> {c.title}
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="pod-feed">
        <b>RSS feed</b>
        <code>{pub.feed}</code>
        <button type="button" className="btn small" onClick={() => copy(pub.feed, "Feed link copied.")}>Copy</button>
      </div>
      {!cover && (
        <p className="small pod-note">
          {kit.coverNote ?? "This show has no cover yet."} Apple Podcasts and Spotify need one.{" "}
          <button type="button" className="btn small" disabled={busy || !showKey} onClick={paintCover}>{busy ? "Bea is painting…" : "Paint the cover"}</button>
        </p>
      )}
      <p className="muted small">Nina and Max are AI voices. Check the facts before you share the episode.</p>
    </div>
  );
}

function ClipsTab({ ex, cover, clips, setClips }: { ex: Podcast; cover: boolean; clips: { name: string; url: string; blob: Blob }[]; setClips: (c: { name: string; url: string; blob: Blob }[]) => void }) {
  const kit = ex.kit, pub = kit.published!;
  const [busy, setBusy] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const make = async () => {
    if (!canRecordClips()) return actions.toast("This browser can't record video. Try Chrome or Edge on a computer.");
    const ac = new AbortController();
    stop.current = ac;
    try {
      setBusy("Loading the episode…");
      const episode = await loadEpisode(pub.audio);
      let img: HTMLImageElement | null = null;
      if (cover) {
        img = new Image();
        img.src = `${pub.show}/cover.jpg`;
        await img.decode().catch(() => (img = null));
      }
      const out: { name: string; url: string; blob: Blob }[] = [];
      for (let i = 0; i < kit.plan.clips.length; i++) {
        const c = kit.plan.clips[i];
        const t = clipLines(kit, c);
        if (!t) continue;
        const audio = slice(episode, t.a, t.seconds);
        const v = await renderClip({ cover: img, show: kit.show.title, title: c.title, lines: t.lines, audio }, (s, total) => setBusy(`Clip ${i + 1} of ${kit.plan.clips.length}: ${Math.round(s)}s of ${Math.round(total)}s`), ac.signal);
        out.push({ name: `clip-${i + 1}-${slug(c.title)}.${v.ext}`, url: URL.createObjectURL(v.blob), blob: v.blob });
        setClips([...out]);
      }
      actions.toast(`Bea made ${out.length} clip${out.length === 1 ? "" : "s"}.`);
    } catch (err) {
      if ((err as Error).name !== "AbortError") actions.toast("The clips didn't finish. Please try again.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="pod-clips">
      <p className="small">Three stretches of the conversation that work on their own, as vertical videos (1080 × 1920) with the words on screen: for Reels, TikTok, Shorts or a post. Made here in your browser in real time, so it takes about as long as the clips.</p>
      <ol className="small">
        {kit.plan.clips.map((c, i) => (
          <li key={i}>
            <b>{c.title}</b> <span className="muted">({kit.plan.lines.slice(c.from, c.to + 1).map((l) => (l.who === "nina" ? "Nina" : "Max")).join(", ")})</span>
          </li>
        ))}
      </ol>
      {busy ? (
        <p className="small">
          {busy} <button type="button" className="btn small" onClick={() => stop.current?.abort()}>Stop</button>
        </p>
      ) : (
        <button type="button" className="btn" onClick={make}>{clips.length ? "Make them again" : "Make the three clips"}</button>
      )}
      <div className="pod-clip-row">
        {clips.map((c) => (
          <figure key={c.name}>
            <video src={c.url} controls playsInline />
            <figcaption>
              <a href={c.url} download={c.name}>Download</a>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

function SubmitTab({ ex, showKey, cover }: { ex: Podcast; showKey?: string; cover: boolean }) {
  const kit = ex.kit, pub = kit.published!;
  const [author, setAuthor] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState<PodcastCategory>(kit.show.category);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const save = async () => {
    if (!showKey || !kit.show.id) return actions.toast("Only the browser that made this show can change it.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return actions.toast("That email doesn't look right.");
    setBusy(true);
    try {
      await api.podcastEdit({ id: kit.show.id, key: showKey, author: author.trim(), email: email.trim(), category });
      setSaved(true);
      actions.toast("Saved to the show's feed.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't save. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pod-submit">
      <p className="small">Apple Podcasts and Spotify read your show from its RSS feed. New episodes on this show show up there by themselves.</p>
      <ol className="small">
        <li>
          <b>Your name and an email on the feed.</b> Apple and Spotify email a code there to check the show is yours. <em>Both are shown in the public feed</em>; leave the email empty to take it off again.
          {showKey ? (
            <div className="pod-form">
              <input placeholder="Your name or your brand" value={author} maxLength={80} onChange={(e) => setAuthor(e.target.value)} />
              <input placeholder="Email for the feed" type="email" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} />
              <select value={category} onChange={(e) => setCategory(e.target.value as PodcastCategory)}>
                {PODCAST_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <button type="button" className="btn small" disabled={busy} onClick={save}>{busy ? "Saving…" : saved ? "Saved" : "Save to the feed"}</button>
            </div>
          ) : (
            <p className="muted small">This show was made in another browser: its key is kept there.</p>
          )}
        </li>
        <li><b>A cover.</b> {cover ? "Done: the show has Bea's cover (1440 × 1440, inside the 1400 to 3000 Apple asks for)." : "Paint it from the Listen tab first."}</li>
        <li><b>Apple:</b> <a href="https://podcastsconnect.apple.com" target="_blank" rel="noopener">Apple Podcasts Connect</a> → New show → "Add a show with an RSS feed" → paste the feed.</li>
        <li><b>Spotify:</b> <a href="https://creators.spotify.com" target="_blank" rel="noopener">Spotify for Creators</a> → "Find an existing show" → paste the feed → enter the code they email you.</li>
      </ol>
      <div className="pod-feed">
        <code>{pub.feed}</code>
        <button type="button" className="btn small" onClick={() => copy(pub.feed, "Feed link copied.")}>Copy the feed</button>
      </div>
      <p className="muted small">Episodes stay up for a year after they're published. Say on the show that the hosts are AI voices; both directories ask for honest show details.</p>
    </div>
  );
}

function KitTab({ r, ex, cover, clips, showKey }: { r: Result; ex: Podcast; cover: boolean; clips: { name: string; blob: Blob }[]; showKey?: string }) {
  const kit = ex.kit, pub = kit.published!;
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<"" | "episode" | "show">("");
  const name = useMemo(() => slug(kit.plan.episode.title), [kit.plan.episode.title]);
  const zip = async () => {
    setBusy(true);
    try {
      const [mp3, img] = await Promise.all([
        fetch(pub.audio).then((x) => (x.ok ? x.blob() : undefined)).catch(() => undefined),
        cover ? fetch(`${pub.show}/cover.jpg`).then((x) => (x.ok ? x.blob() : undefined)).catch(() => undefined) : Promise.resolve(undefined),
      ]);
      downloadBlob(await podcastZip(kit, { mp3, cover: img, clips }), `${name}-podcast-kit.zip`);
    } finally {
      setBusy(false);
    }
  };
  const del = async (what: "episode" | "show") => {
    if (!showKey || !kit.show.id) return actions.toast("Only the browser that made this show can delete it.");
    if (!window.confirm(what === "show" ? `Delete the whole show “${kit.show.title}” and all its episodes? Its feed stops working for everyone.` : `Delete episode ${pub.n}? It leaves the show and its feed.`)) return;
    try {
      await api.podcastDelete({ id: kit.show.id, key: showKey, ...(what === "episode" ? { n: pub.n } : {}) });
      if (what === "show") showsUi.remove(kit.show.id);
      setGone(what);
      actions.toast(what === "show" ? "The show is deleted." : "The episode is deleted.");
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "That didn't work. Please try again.");
    }
  };
  void r;
  return (
    <div className="pod-kit">
      <p className="small">The podcast kit: the MP3, the cover, the script, the show notes, the chapters{clips.length ? `, the ${clips.length} clips you made` : ""} and how to put the show on Apple Podcasts and Spotify.</p>
      <button type="button" className="btn" disabled={busy || !!gone} onClick={zip}>{busy ? "Packing…" : "Download the podcast kit (ZIP)"}</button>
      <h5>Show notes</h5>
      <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(`${kit.plan.episode.description}\n\n${kit.plan.notes}`) }} />
      {showKey && (
        <p className="small pod-danger">
          {gone ? (
            <span className="muted">{gone === "show" ? "The show is deleted." : "This episode is deleted."}</span>
          ) : (
            <>
              <button type="button" className="btn small ghost" onClick={() => del("episode")}>Delete this episode</button>{" "}
              <button type="button" className="btn small ghost" onClick={() => del("show")}>Delete the whole show</button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
