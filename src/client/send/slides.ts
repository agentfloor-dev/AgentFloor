// Any result as slides: the deck itself when the result is one, otherwise the same slides presentation
// mode makes (a title slide, then one per section, with who presents it in the notes). They go to
// Google Slides through Drive, or download as .pptx for Canva (Canva has no import link for other
// sites, so the visitor imports the file there: Create a design → Import file).
import { buildDeck } from "../docs/deck";
import { downloadBlob } from "../meeting/docx";
import { buildSlides, slidesToDeck } from "../present-slides";
import type { Result } from "../store";
import { sendDeckToSlides } from "./drive";

export const CANVA_URL = "https://www.canva.com/";

const fileName = (title: string) => `${title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "agentfloor-slides"}.pptx`;

/** Does this result have something to put on slides? */
export const canMakeSlides = (r: Result) => r.extra?.kind === "deck" || buildSlides(r).length > 1;

export async function deckBlob(r: Result): Promise<Blob> {
  const ex = r.extra;
  if (ex?.kind === "deck") return buildDeck(ex.spec, ex.spec.theme, ex.images ?? {});
  return buildDeck(slidesToDeck(r.title, buildSlides(r)));
}

/** Into Google Slides; resolves with the link. */
export async function sendToGoogleSlides(r: Result): Promise<string> {
  return sendDeckToSlides(r.title, await deckBlob(r));
}

/** Download the .pptx (for Canva, PowerPoint or Keynote). */
export async function downloadSlides(r: Result): Promise<void> {
  downloadBlob(await deckBlob(r), fileName(r.title));
}
