// Podcast Studio's kit: the episode (a player with chapters you can jump to, and its page, show and feed),
// Bea's three clips for social posts (made here in the browser from the episode), putting the show on Apple
// Podcasts and Spotify (the name and email they need go in the feed), the script, and the kit as a ZIP. The
// show's key, kept in this browser, lets the visitor edit or delete the show and its episodes.
// Level 2: the season (what's made, what's next, and making the next one), the video podcast (the whole episode
// in 16:9 for YouTube, with a description that has the chapters) next to the clips, the player for any website
// with the plays only the owner sees, and the whole show as one ZIP.
import { useEffect, useMemo, useRef, useState } from "react";
import { clock, embedCode, PODCAST_CATEGORIES, scriptMarkdown, youtubeDescription, type PodcastCategory, type PodcastStats, type SeasonItem } from "../../shared/podcast";
import { api, ApiFailure } from "../api";
import { paint } from "../images/pablo";
import { renderMarkdown } from "../markdown";
import { downloadBlob } from "../meeting/docx";
import { canRecordClips, clipLines, loadEpisode, podcastZip, renderClip, renderEpisodeVideo, showZip, slice } from "../podcast/media";
import { showsUi, useShows } from "../podcast/shows";
import { actions, useStore, type Result, type ResultExtra } from "../store";
import { SendListens } from "./Floor5Pass";
import { SendRelease } from "./Floors45Pass";

type Podcast = Extract<ResultExtra, { kind: "podcast" }>;
const TABS = ["Listen", "Season", "Video & clips", "Your site", "Apple & Spotify", "Script", "Kit"] as const;

interface ShowInfo {
  title: string;
  about: string;
  hasCover: boolean;
  season: SeasonItem[];
  episodes: { n: number; title: string; description: string; seconds: number }[];
}
/** The show as its page has it now (episodes made since, its season). */
function useShowInfo(id?: string): ShowInfo | null | undefined {
  const [info, setInfo] = useState<ShowInfo | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return setInfo(null);
    let live = true;
    fetch(`/api/podcast/show/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && setInfo(j as ShowInfo | null))
      .catch(() => live && setInfo(null));
    return () => {
      live = false;
    };
  }, [id]);
  return info;
}

/** Under the composer: the next episode in the picked show's season, to make with one click. */
export function NextUp({ id, onUse }: { id: string; onUse: (task: string) => void }) {
  const info = useShowInfo(id);
  const next = info?.season?.[info.episodes.length];
  if (!next) return null;
  return (
    <p className="small pod-nextup">
      Next in the season: <b>{info!.episodes.length + 1}. {next.title}</b>{" "}
      <button type="button" className="btn small ghost" onClick={() => onUse(`Episode ${info!.episodes.length + 1}: ${next.title}${next.idea ? `. ${next.idea}` : ""}`)}>Use it</button>
    </p>
  );
}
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
  const [video, setVideo] = useState<{ name: string; url: string; blob: Blob; ext: string } | null>(null);
  if (!pub) return <p className="muted small">This episode wasn't published. Ask Podcast Studio for it again.</p>;
  return (
    <div className="doc-extras finance-extras podcast-extras">
      <div className="fin-tabs" role="tablist">
        {TABS.filter((t) => t !== "Season" || !!kit.show.id).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
            {t === "Video & clips" && clips.length + (video ? 1 : 0) > 0 && <i className="lgl-count">{clips.length + (video ? 1 : 0)}</i>}
          </button>
        ))}
      </div>
      {tab === "Listen" && <ListenTab ex={ex} cover={cover} showKey={key} onCover={() => setCover(true)} />}
      {tab === "Season" && <SeasonTab ex={ex} />}
      {tab === "Video & clips" && (
        <>
          <VideoTab ex={ex} cover={cover} video={video} setVideo={setVideo} />
          <ClipsTab ex={ex} cover={cover} clips={clips} setClips={setClips} />
        </>
      )}
      {tab === "Your site" && <SiteTab ex={ex} showKey={key} />}
      {tab === "Apple & Spotify" && <SubmitTab ex={ex} showKey={key} cover={cover} />}
      {tab === "Script" && <article className="markdown pod-script" dangerouslySetInnerHTML={{ __html: renderMarkdown(scriptMarkdown(kit.plan)) }} />}
      {tab === "Kit" && <KitTab r={r} ex={ex} cover={cover} clips={clips} video={video} showKey={key} />}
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
          {kit.plan.guest && <p className="small muted">With {kit.plan.guest.name} as the guest, in their own voice.</p>}
          {kit.plan.source && (
            <p className="small muted">
              Made from {kit.plan.source.url ? <a href={kit.plan.source.url} target="_blank" rel="noopener noreferrer">{kit.plan.source.title}</a> : kit.plan.source.title}
            </p>
          )}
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
        const v = await renderClip({ cover: img, show: kit.show.title, title: c.title, lines: t.lines, audio, guest: kit.plan.guest?.name }, (s, total) => setBusy(`Clip ${i + 1} of ${kit.plan.clips.length}: ${Math.round(s)}s of ${Math.round(total)}s`), ac.signal);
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
      <h5>Clips for Shorts, Reels and TikTok (9:16)</h5>
      <p className="small">Three stretches of the conversation that work on their own, as vertical videos (1080 × 1920) with the words on screen. Made here in your browser in real time, so it takes about as long as the clips.</p>
      <ol className="small">
        {kit.plan.clips.map((c, i) => (
          <li key={i}>
            <b>{c.title}</b> <span className="muted">({kit.plan.lines.slice(c.from, c.to + 1).map((l) => (l.who === "nina" ? "Nina" : l.who === "max" ? "Max" : kit.plan.guest?.name ?? "Guest")).join(", ")})</span>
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

function KitTab({ r, ex, cover, clips, video, showKey }: { r: Result; ex: Podcast; cover: boolean; clips: { name: string; blob: Blob }[]; video: { blob: Blob; ext: string } | null; showKey?: string }) {
  const kit = ex.kit, pub = kit.published!;
  const [busy, setBusy] = useState(false);
  const [whole, setWhole] = useState("");
  const wholeShow = async () => {
    setWhole("Getting the show…");
    try {
      const info = (await fetch(`/api/podcast/show/${pub.showId}`).then((x) => (x.ok ? x.json() : null))) as ShowInfo | null;
      if (!info) return actions.toast("That show isn't up any more.");
      const img = info.hasCover ? await fetch(`${pub.show}/cover.jpg`).then((x) => (x.ok ? x.blob() : undefined)).catch(() => undefined) : undefined;
      const blob = await showZip({ show: { id: pub.showId, title: info.title, about: info.about, url: pub.show, feed: pub.feed, season: info.season ?? [] }, episodes: info.episodes, cover: img }, (d, t) => setWhole(`Packing episode ${d} of ${t}…`));
      downloadBlob(blob, `${slug(info.title)}-the-whole-show.zip`);
    } catch {
      actions.toast("The show didn't pack. Please try again.");
    } finally {
      setWhole("");
    }
  };
  const [gone, setGone] = useState<"" | "episode" | "show">("");
  const name = useMemo(() => slug(kit.plan.episode.title), [kit.plan.episode.title]);
  const zip = async () => {
    setBusy(true);
    try {
      const [mp3, img] = await Promise.all([
        fetch(pub.audio).then((x) => (x.ok ? x.blob() : undefined)).catch(() => undefined),
        cover ? fetch(`${pub.show}/cover.jpg`).then((x) => (x.ok ? x.blob() : undefined)).catch(() => undefined) : Promise.resolve(undefined),
      ]);
      downloadBlob(await podcastZip(kit, { mp3, cover: img, clips, ...(video ? { video } : {}) }), `${name}-podcast-kit.zip`);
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
      <p className="small">The podcast kit: the MP3, the cover, the script, the show notes, the chapters{video ? ", the video podcast" : ""}{clips.length ? `, the ${clips.length} clips you made` : ""}, the YouTube description, the player for your site and how to put the show on Apple Podcasts and Spotify.</p>
      <p>
        <button type="button" className="btn" disabled={busy || !!gone} onClick={zip}>{busy ? "Packing…" : "Download this episode's kit (ZIP)"}</button>{" "}
        <button type="button" className="btn ghost" disabled={!!whole || gone === "show"} onClick={wholeShow}>{whole || "Download the whole show (ZIP)"}</button>
      </p>
      <p className="muted small">The whole show: every episode's MP3, transcript and chapters (the latest 20), the cover, the season and the player code.</p>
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

function SeasonTab({ ex }: { ex: Podcast }) {
  const kit = ex.kit;
  const info = useShowInfo(kit.show.id);
  if (info === undefined) return <p className="muted small">Getting the show…</p>;
  const season = info?.season?.length ? info.season : kit.plan.season ?? [];
  const made = info?.episodes.length ?? 1;
  if (!season.length)
    return (
      <div className="pod-season">
        <p className="small">This show was started before seasons. Its next episode can still follow on from this one: pick the show in the task box.</p>
        <SendRelease show={kit.show.title} />
      </div>
    );
  const next = season[made];
  const useNext = () => {
    if (!kit.show.id || !next) return;
    showsUi.pick(kit.show.id);
    useStore.setState({ outputKind: "podcast", draft: `Episode ${made + 1}: ${next.title}${next.idea ? `. ${next.idea}` : ""}` });
    actions.toast("The next episode is in the task box. Give it to Podcast Studio when you're ready.");
  };
  return (
    <div className="pod-season">
      <p className="small">Quinn planned a season of {season.length} for “{kit.show.title}”. Each episode picks up where the last left off, and the show page lists what's coming up.</p>
      <ol className="pod-season-list">
        {season.map((x, i) => (
          <li key={i} className={i < made ? "made" : i === made ? "next" : ""}>
            <b>{x.title}</b>
            {x.idea && <span className="muted small"> {x.idea}</span>}
            {i < made && <i className="pod-tag">made</i>}
            {i === made && <i className="pod-tag next">next</i>}
          </li>
        ))}
      </ol>
      {next ? <button type="button" className="btn" onClick={useNext}>Make episode {made + 1}</button> : <p className="small">The whole season is made.</p>}
      <SendRelease show={kit.show.title} episode={next?.title} />
    </div>
  );
}

function VideoTab({ ex, cover, video, setVideo }: { ex: Podcast; cover: boolean; video: { name: string; url: string } | null; setVideo: (v: { name: string; url: string; blob: Blob; ext: string } | null) => void }) {
  const kit = ex.kit, pub = kit.published!;
  const [busy, setBusy] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const desc = useMemo(() => youtubeDescription(kit), [kit]);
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
      const v = await renderEpisodeVideo(kit, episode, img, (s, total) => setBusy(`Recording: ${clock(s)} of ${clock(total)}`), ac.signal);
      setVideo({ name: `${slug(kit.plan.episode.title)}-video.${v.ext}`, url: URL.createObjectURL(v.blob), blob: v.blob, ext: v.ext });
      actions.toast("The video podcast is ready.");
    } catch (err) {
      if ((err as Error).name !== "AbortError") actions.toast("The video didn't finish. Please try again.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="pod-video">
      <h5>The video podcast for YouTube (16:9)</h5>
      <p className="small">The whole episode as a 1920 × 1080 video: the cover, who's speaking and what they say, the chapter you're in and a waveform. Made here in your browser in real time, so it takes as long as the episode ({clock(pub.seconds)}). Keep this tab open while it records.</p>
      {busy ? (
        <p className="small">
          {busy} <button type="button" className="btn small" onClick={() => stop.current?.abort()}>Stop</button>
        </p>
      ) : (
        <button type="button" className="btn" onClick={make}>{video ? "Make it again" : "Make the video podcast"}</button>
      )}
      {video && (
        <figure className="pod-wide">
          <video src={video.url} controls playsInline />
          <figcaption>
            <a href={video.url} download={video.name}>Download the video</a>
          </figcaption>
        </figure>
      )}
      <div className="pod-yt">
        <b>YouTube description, with chapters</b>
        <textarea readOnly rows={8} value={desc} />
        <button type="button" className="btn small" onClick={() => copy(desc, "Description copied.")}>Copy</button>
      </div>
    </div>
  );
}

function SiteTab({ ex, showKey }: { ex: Podcast; showKey?: string }) {
  const kit = ex.kit, pub = kit.published!;
  const [which, setWhich] = useState<"episode" | "show">("episode");
  const [stats, setStats] = useState<PodcastStats | null>(null);
  const code = embedCode(pub.show, which === "episode" ? pub.n : undefined);
  useEffect(() => {
    if (!showKey || !kit.show.id) return;
    let live = true;
    api.podcastStats({ id: kit.show.id, key: showKey }).then((s) => live && setStats(s)).catch(() => {});
    return () => {
      live = false;
    };
  }, [showKey, kit.show.id]);
  return (
    <div className="pod-site">
      <p className="small">Put a player on your own website, blog or link page. Paste this where it should go: it plays the episode with the cover and links the transcript and the feed.</p>
      <div className="fin-tabs pod-which" role="tablist">
        <button type="button" role="tab" aria-selected={which === "episode"} className={which === "episode" ? "on" : ""} onClick={() => setWhich("episode")}>This episode</button>
        <button type="button" role="tab" aria-selected={which === "show"} className={which === "show" ? "on" : ""} onClick={() => setWhich("show")}>The whole show (always the latest)</button>
      </div>
      <div className="pod-feed">
        <code>{code}</code>
        <button type="button" className="btn small" onClick={() => copy(code, "Player code copied.")}>Copy</button>
      </div>
      <iframe className="pod-embed-preview" src={`${pub.show}${which === "episode" ? `/${pub.n}` : ""}/embed`} title="The player, as it looks on your site" loading="lazy" height={which === "episode" ? 200 : 360} />
      <h5>Listeners</h5>
      {!showKey ? (
        <p className="muted small">Only the browser that made this show can see its listeners.</p>
      ) : !stats ? (
        <p className="muted small">Counting…</p>
      ) : (
        <>
          <p className="small">
            <b>{stats.total}</b> listen{stats.total === 1 ? "" : "s"} in all, <b>{stats.week}</b> in the last 7 days · on your site {stats.by.embed} · on the episode pages {stats.by.page} · in podcast apps {stats.by.app}
          </p>
          <ul className="small pod-stats">
            {stats.episodes.map((e) => (
              <li key={e.n}>
                {e.n}. {e.title} <span className="muted">{e.total} ({e.week} this week)</span>
              </li>
            ))}
          </ul>
          <p className="muted small">Only you see these. A listen is one person playing an episode on a day; we keep a scrambled key for it, never who they are, and drop it after 120 days.</p>
          <SendListens stats={stats} show={kit.show.title} />
        </>
      )}
    </div>
  );
}
