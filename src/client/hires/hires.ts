// "Hire your own": up to three employees the visitor designs (name, role, skills, look). Saved in this
// browser; they get a desk at the free ends of the business wing's shared desk, Jason can delegate to
// them, and you can chat with them like anyone else.
import { create } from "zustand";
import { HIRE_IDS, HIRE_SLOTS, TEAM_BY_ID, type Employee, type HairStyle, type HireId } from "../../shared/team";
import { hireSchema, type HireDef } from "../../shared/hires";
import type { Look } from "../office/personas";

export interface HireLook {
  shirt: string;
  hair: string;
  hairStyle: HairStyle;
  skin: string;
  glasses?: "round" | "square";
  jacket?: string;
  beard?: string;
}

export interface HireSpec extends HireDef {
  look: HireLook;
  hiredAt: number;
}

const KEY = "agentfloor.hires";
const DEFAULTS = Object.fromEntries(HIRE_SLOTS.map((e) => [e.id, { ...e }])) as Record<HireId, Employee>;

function load(): HireSpec[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]") as HireSpec[];
    // checked again on the way in, like when they were made: the name and role are shown in the office
    return list.filter((h) => h && h.look && hireSchema.safeParse({ id: h.id, name: h.name, role: h.role, skills: h.skills }).success).slice(0, HIRE_IDS.length);
  } catch {
    return [];
  }
}

export const useHires = create<{ list: HireSpec[]; open: boolean; editing: HireId | "new" | null; draft: Pick<HireDef, "name" | "role" | "skills"> | null }>(() => ({ list: load(), open: false, editing: null, draft: null }));

/** Write the hires into the team (names, roles, looks) so every view and request sees them. */
export function applyHires(list = useHires.getState().list) {
  for (const id of HIRE_IDS) {
    const e = TEAM_BY_ID[id] as Employee & { look?: Look };
    const h = list.find((x) => x.id === id);
    Object.assign(e, DEFAULTS[id]);
    delete e.look;
    if (!h) continue;
    Object.assign(e, {
      name: h.name,
      role: h.role,
      skills: h.skills,
      bio: `Hired by you: ${h.role}.`,
      workingStatus: "Working on it…",
      delegatable: true,
      chattable: true,
      shirt: h.look.shirt,
      hair: h.look.hair,
      hairStyle: h.look.hairStyle,
      skin: h.look.skin,
    });
    e.look = { pants: "#1F2937", shoes: "#111827", build: "regular", ...(h.look.glasses ? { glasses: h.look.glasses } : {}), ...(h.look.jacket ? { jacket: h.look.jacket } : {}), ...(h.look.beard ? { beard: h.look.beard, beardStyle: "trim" as const } : {}) };
  }
  for (const l of listeners) l(list.map((h) => h.id));
}

const listeners = new Set<(ids: HireId[]) => void>();
/** The office scene listens so the hires appear at (and leave) their desks. */
export function onHiresChanged(fn: (ids: HireId[]) => void) {
  listeners.add(fn);
  fn(useHires.getState().list.map((h) => h.id));
  return () => {
    listeners.delete(fn);
  };
}

function save(list: HireSpec[]) {
  useHires.setState({ list });
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full: lasts for this visit */
  }
  applyHires(list);
}

export const hiresUi = {
  open: (editing: HireId | "new" | null = null) => useHires.setState({ open: true, editing }),
  /** A new hire with the name, role and skills filled in (Agent Studio's "Hire into your office"). */
  openWith: (draft: Pick<HireDef, "name" | "role" | "skills">) => useHires.setState({ open: true, editing: "new", draft }),
  close: () => useHires.setState({ open: false, editing: null, draft: null }),
  /** a free desk, or null when all three are taken */
  freeSlot: (): HireId | null => HIRE_IDS.find((id) => !useHires.getState().list.some((h) => h.id === id)) ?? null,
  save(h: HireSpec) {
    const list = useHires.getState().list.filter((x) => x.id !== h.id);
    save([...list, h].sort((a, b) => a.id.localeCompare(b.id)));
  },
  remove(id: HireId) {
    save(useHires.getState().list.filter((h) => h.id !== id));
  },
};

/** What the worker needs to know about the hires (sent with each team task). */
export function hireDefs(): HireDef[] {
  return useHires.getState().list.map(({ id, name, role, skills }) => ({ id, name, role, skills }));
}
export function hireDef(id: string): HireDef | undefined {
  return hireDefs().find((h) => h.id === id);
}

applyHires();

if (import.meta.env.DEV) Object.assign(window, { __hires: { hiresUi, useHires, applyHires } }); // for local tests and films
