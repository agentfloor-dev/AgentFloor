// Your own desk (see shared/desks.ts): what's drawn on App Studio's free desk ends, your desk's settings, and
// the card that opens when you click a desk.
import { create } from "zustand";
import { placeDesks, type DeskCard, type DeskSave } from "../../shared/desks";
import { api, ApiFailure } from "../api";
import { actions, useStore } from "../store";

export const useDesks = create<{
  mine: DeskCard | null;
  others: DeskCard[];
  /** one per slot (null: the shared table as usual) */
  placed: (DeskCard | null)[];
  loaded: boolean;
  /** the settings dialog */
  editing: boolean;
  /** the card for a desk someone clicked (its slot) */
  card: number | null;
  saving: boolean;
}>(() => ({ mine: null, others: [], placed: placeDesks(null, []), loaded: false, editing: false, card: null, saving: false }));

function set(mine: DeskCard | null, others: DeskCard[]) {
  useDesks.setState({ mine, others, placed: placeDesks(mine, others), loaded: true });
}

let timer = 0;
export async function loadDesks() {
  try {
    const r = await api.desks(useStore.getState().visitorId);
    set(r.mine, r.others);
  } catch {
    useDesks.setState({ loaded: true });
  }
}

/** Load now and every few minutes (others change their desks too). */
export function startDesks() {
  if (timer) return;
  void loadDesks();
  timer = window.setInterval(() => document.visibilityState === "visible" && void loadDesks(), 5 * 60_000);
}

export const desks = {
  edit: () => useDesks.setState({ editing: true, card: null }),
  closeEdit: () => useDesks.setState({ editing: false }),
  open: (slot: number) => (useDesks.getState().placed[slot]?.mine ? useDesks.setState({ editing: true, card: null }) : useDesks.setState({ card: slot })),
  closeCard: () => useDesks.setState({ card: null }),
  async save(b: Omit<DeskSave, "visitorId">): Promise<boolean> {
    useDesks.setState({ saving: true });
    try {
      const { desk } = await api.deskSave({ ...b, visitorId: useStore.getState().visitorId });
      set(desk, useDesks.getState().others);
      return true;
    } catch (err) {
      actions.toast(err instanceof ApiFailure ? err.message : "Your desk couldn't be saved. Please try again.");
      return false;
    } finally {
      useDesks.setState({ saving: false });
    }
  },
  async release() {
    try {
      await api.deskRelease({ visitorId: useStore.getState().visitorId });
      set(null, useDesks.getState().others);
      actions.toast("Your desk is free again.");
    } catch {
      actions.toast("That didn't work. Please try again.");
    }
  },
  async report(id: string) {
    try {
      await api.deskReport({ visitorId: useStore.getState().visitorId, id });
      actions.toast("Thanks. Desks that get reported are hidden.");
      set(useDesks.getState().mine, useDesks.getState().others.filter((d) => d.id !== id));
    } catch {
      actions.toast("That didn't work. Please try again.");
    }
    useDesks.setState({ card: null });
  },
};
