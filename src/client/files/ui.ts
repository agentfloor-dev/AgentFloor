// State of the Files window (explorer + open tabs) and the "ask the team" dialog.
import { create } from "zustand";

interface FilesUi {
  open: boolean;
  /** Folder new files and uploads go into. */
  dir: string;
  expanded: string[];
  tabs: string[];
  active: string | null;
  /** Folder or file the visitor wants the team to check. */
  ask: string | null;
}

export const useFilesUi = create<FilesUi>(() => ({ open: false, dir: "/", expanded: ["/", "/Results"], tabs: [], active: null, ask: null }));

export const filesUi = {
  open(path?: string, isFile = false) {
    useFilesUi.setState((s) => {
      if (!path) return { open: true };
      const parts = path.split("/");
      const chain: string[] = [];
      for (let i = 1; i < parts.length - (isFile ? 1 : 0); i++) chain.push(parts.slice(0, i + 1).join("/") || "/");
      const local = path.startsWith("local:") ? path.slice(0, path.indexOf(":", 6) + 1) + "/" : null;
      const expanded = [...new Set([...s.expanded, ...(local ? [local] : ["/"]), ...chain.filter((c) => !c.endsWith(":"))])];
      if (!isFile) return { open: true, dir: path, expanded: [...new Set([...expanded, path])] };
      return { open: true, expanded, tabs: s.tabs.includes(path) ? s.tabs : [...s.tabs, path].slice(-8), active: path };
    });
  },
  close: () => useFilesUi.setState({ open: false }),
  closeTab(path: string) {
    useFilesUi.setState((s) => {
      const tabs = s.tabs.filter((t) => t !== path);
      return { tabs, active: s.active === path ? (tabs[tabs.length - 1] ?? null) : s.active };
    });
  },
  /** Keep open tabs pointing at the right place after a rename or move. */
  renamed(from: string, to: string) {
    const fix = (p: string) => (p === from || p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
    useFilesUi.setState((s) => ({ tabs: s.tabs.map(fix), active: s.active && fix(s.active), dir: fix(s.dir), expanded: s.expanded.map(fix) }));
  },
  removed(path: string) {
    const gone = (p: string) => p === path || p.startsWith(`${path}/`);
    useFilesUi.setState((s) => {
      const tabs = s.tabs.filter((t) => !gone(t));
      return { tabs, active: s.active && gone(s.active) ? (tabs[tabs.length - 1] ?? null) : s.active, dir: gone(s.dir) ? "/" : s.dir };
    });
  },
};
