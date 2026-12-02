// Published pages and the gallery, in the browser: publish a website or app prototype, keep the
// owner's delete links in this browser, update or unpublish, browse the gallery and remix an idea.
import { gameHtml } from "../../shared/gamestudio";
import { create } from "zustand";
import { api, ApiFailure } from "../api";
import { HERO_SRC } from "../../shared/site";
import type { GalleryItem, PageKind } from "../../shared/pages";
import { actions, useStore, type PublishedPage, type Result } from "../store";

const KEY = "agentfloor.pages";

export interface MyPage extends PublishedPage {
  title: string;
  kind: PageKind;
}

function load(): MyPage[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]") as MyPage[];
    const now = Date.now() / 1000;
    return Array.isArray(v) ? v.filter((p) => p && p.expiresAt > now) : [];
  } catch {
    return [];
  }
}
function save(pages: MyPage[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pages.slice(0, 100)));
  } catch {
    /* storage full or blocked */
  }
}

interface PagesState {
  open: boolean;
  /** the gallery item being looked at */
  viewing: { item: GalleryItem; html: string } | null;
  items: GalleryItem[];
  loading: boolean;
  done: boolean;
  mine: MyPage[];
  busy: boolean;
}

export const usePages = create<PagesState>(() => ({ open: false, viewing: null, items: [], loading: false, done: false, mine: load(), busy: false }));

/** The HTML that goes online for a result (a website's hero image goes inline). */
export function pageHtml(r: Result): string | null {
  const ex = r.extra;
  if (ex?.kind === "site") return ex.hero ? ex.html.split(HERO_SRC).join(ex.hero.dataUrl) : ex.html;
  if (ex?.kind === "app") return ex.html;
  if (ex?.kind === "game") return gameHtml(ex.kit);
  return null;
}

function remember(p: MyPage) {
  const mine = [p, ...usePages.getState().mine.filter((x) => x.slug !== p.slug)];
  usePages.setState({ mine });
  save(mine);
}
function forget(slug: string) {
  const mine = usePages.getState().mine.filter((x) => x.slug !== slug);
  usePages.setState({ mine });
  save(mine);
}

export const pagesUi = {
  open: (slug?: string) => {
    usePages.setState({ open: true });
    void pagesUi.load(true).then(() => (slug ? pagesUi.view(slug) : undefined));
  },
  close: () => usePages.setState({ open: false, viewing: null }),

  async load(fresh = false) {
    const s = usePages.getState();
    if (s.loading || (!fresh && s.done)) return;
    usePages.setState({ loading: true });
    try {
      const before = fresh ? undefined : s.items[s.items.length - 1]?.createdAt;
      const { items } = await api.gallery(before);
      usePages.setState({ items: fresh ? items : [...s.items, ...items], done: items.length < 24, loading: false });
    } catch {
      usePages.setState({ loading: false });
    }
  },

  async view(slug: string) {
    try {
      usePages.setState({ viewing: await api.galleryItem(slug) });
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Couldn't open that page.");
    }
  },

  /** Start your own version of a gallery page: the idea goes into the composer. */
  remix(item: GalleryItem) {
    const idea = item.task || item.summary || item.title;
    useStore.setState({
      outputKind: item.kind === "app" ? "app" : item.kind === "game" ? "game" : "site",
      draft: `Remix of “${item.title}”: ${idea}`.slice(0, 1500),
      remixOf: item.slug,
      selected: null,
    });
    pagesUi.close();
    window.setTimeout(() => document.getElementById("task")?.focus(), 50);
    actions.toast("The idea is in the task box. Make it your own, then give it to the team.");
  },

  async publish(r: Result, o: { title: string; summary: string; gallery: boolean }): Promise<boolean> {
    const ex = r.extra;
    const html = pageHtml(r);
    if (!html || (ex?.kind !== "site" && ex?.kind !== "app" && ex?.kind !== "game")) return false;
    usePages.setState({ busy: true });
    try {
      const res = await api.publishPage({
        visitorId: useStore.getState().visitorId,
        kind: ex.kind,
        title: o.title,
        summary: o.summary,
        task: r.task.slice(0, 1000),
        html,
        gallery: o.gallery,
        remixOf: ex.remixOf,
      });
      const published: PublishedPage = { slug: res.slug, url: res.url, token: res.deleteToken, gallery: res.gallery, expiresAt: res.expiresAt, htmlLength: html.length };
      actions.updateExtra(r.id, { ...ex, published });
      remember({ ...published, title: o.title, kind: ex.kind });
      actions.toast(o.gallery ? "It's online and in the gallery." : "It's online. Copy the link to share it.");
      if (o.gallery) void pagesUi.load(true);
      return true;
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Couldn't publish it. Please try again.");
      return false;
    } finally {
      usePages.setState({ busy: false });
    }
  },

  /** Put the latest version online, and/or switch the gallery listing. */
  async update(r: Result, o: { html?: boolean; gallery?: boolean }) {
    const ex = r.extra;
    if ((ex?.kind !== "site" && ex?.kind !== "app" && ex?.kind !== "game") || !ex.published) return;
    const html = o.html ? pageHtml(r) ?? undefined : undefined;
    usePages.setState({ busy: true });
    try {
      const res = await api.updatePage(ex.published.slug, { token: ex.published.token, html, gallery: o.gallery });
      const published = { ...ex.published, gallery: res.gallery, htmlLength: html ? html.length : ex.published.htmlLength };
      actions.updateExtra(r.id, { ...ex, published });
      remember({ ...published, title: r.title, kind: ex.kind });
      actions.toast(html ? "The online version is up to date." : res.gallery ? "It's in the gallery now." : "It's no longer in the gallery.");
      void pagesUi.load(true);
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Couldn't update it. Please try again.");
    } finally {
      usePages.setState({ busy: false });
    }
  },

  async unpublish(slug: string, token: string, resultId?: string) {
    usePages.setState({ busy: true });
    try {
      await api.deletePage(slug, token);
    } catch (err) {
      // already gone is fine; anything else is reported
      if (!(err instanceof ApiFailure) || err.code !== "invalid") {
        actions.toast("Couldn't take it offline. Please try again.");
        usePages.setState({ busy: false });
        return;
      }
    }
    forget(slug);
    if (resultId) {
      const r = useStore.getState().results.find((x) => x.id === resultId);
      if (r && (r.extra?.kind === "site" || r.extra?.kind === "app" || r.extra?.kind === "game")) actions.updateExtra(r.id, { ...r.extra, published: undefined });
    }
    usePages.setState({ busy: false });
    actions.toast("It's offline now.");
    void pagesUi.load(true);
  },
};
