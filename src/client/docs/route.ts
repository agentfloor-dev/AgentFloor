// Decides which job a task becomes: a normal team task, or an office-document job.
import { BUSINESS } from "../../shared/business";
import { businessUi } from "../business/business";
import { projectsUi } from "../projects/projects";
import { languagesIn } from "../../shared/docs";
import { services } from "../services";
import { actions, useStore } from "../store";
import { webPageContext } from "../extension";
import { documentText } from "./attach";

const TRANSLATE_RE = /\b(translat\w*|terjemah\w*|alih bahasa)\b/i;

export { detectOutput } from "./detect";
import { detectOutput } from "./detect";

/** Run whatever the composer holds. Returns false if nothing was started. */
export function runComposer(task: string): boolean {
  const s = useStore.getState();
  const docs = services.docs;
  const tasks = services.tasks;
  if (!docs || !tasks) return false;
  const att = s.attachment;
  const text = task.trim();

  // a page sent from the browser extension goes with this task as context
  if (s.webPage && !att) {
    if (text.length < 3) {
      actions.toast("Say what the team should do with the page.");
      return false;
    }
    const context = webPageContext(s.webPage);
    useStore.setState({ webPage: null });
    void tasks.run(text, context);
    return true;
  }

  if (att?.kind === "image") {
    // the team looks at the picture first, then works on the task as usual
    void tasks.run(text || "Take a look at this image: tell me what it shows and what I should do about it.", undefined, { image: att.dataUrl, imageName: att.name });
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }
  if (att?.kind === "sheet" && s.outputKind === "commerce") {
    // Commerce Desk reads the products or reviews: the figures are worked out by code first
    const sheet = att.sheets[s.docSheet] ?? att.sheets[0];
    void docs.commerce(text.length >= 3 ? text : `A store kit for the products in ${att.name}`, undefined, { name: att.name, rows: sheet.rows });
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }
  if (att?.kind === "sheet" && s.outputKind === "finance") {
    // Finance Desk reads the bank or payment export in the browser: every number is worked out by code
    const sheet = att.sheets[s.docSheet] ?? att.sheets[0];
    void docs.finance(text.length >= 3 ? text : `A finance kit from ${att.name}`, undefined, { name: att.name, rows: sheet.rows });
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }
  if (att?.kind === "sheet" && s.outputKind === "datadesk") {
    // Data Desk reads the file in the browser: Dorian tidies it and every number is worked out by code
    const sheet = att.sheets[s.docSheet] ?? att.sheets[0];
    void docs.datadesk(text.length >= 3 ? text : `A data kit from ${att.name}`, { name: att.name, rows: sheet.rows });
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }
  if (att?.kind === "doc" && s.outputKind === "people") {
    // People Desk reads a job description, a handbook or notes as context (CVs are screened inside the kit)
    void docs.people(text.length >= 3 ? text : `A people kit from ${att.name}`, documentText(att).slice(0, 16_000));
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }
  if (att?.kind === "doc" && s.outputKind === "podcast") {
    // Podcast Studio makes the episode from the file (a PDF or Word document, read in the browser)
    void docs.podcast(text.length >= 3 ? text : `An episode about ${att.name}`, undefined, { name: att.name, text: documentText(att) });
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }
  if (att?.kind === "doc" && s.outputKind === "legal") {
    // Legal Desk: a contract you were sent is cut down in the browser (names, contacts, numbers out), used as the
    // kit's context, and reviewed by Naomi at the end
    void docs.legal(text.length >= 3 ? text : `Review ${att.name} and draft what I need`, { file: att.name, raw: documentText(att) });
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }
  if (att) {
    const wantsTranslate = s.docAction === "translate" || (s.docAction === "auto" && (TRANSLATE_RE.test(text) || att.kind === "slides"));
    if (wantsTranslate) {
      const langs = s.docLangs.length ? s.docLangs : languagesIn(text);
      if (!langs.length) {
        actions.toast("Choose the language(s) Elena should translate into.");
        return false;
      }
      if (att.kind === "sheet" && att.ext === "csv") {
        actions.toast("CSV files can't be translated with formatting. Save it as .xlsx first.");
        return false;
      }
      void docs.translateFile(att, langs.slice(0, 2));
    } else if (att.kind === "sheet") {
      void docs.analyze(att, s.docSheet, text || "Analyse this data and highlight the most important insights, trends and outliers.");
    } else if (att.kind === "doc") {
      if (s.docAction === "analyze") {
        actions.toast("Sofia analyses spreadsheets. For documents, Hana reads and summarises.");
        return false;
      }
      void docs.read(att, text || "Summarise this document: the key points, important numbers and anything I should act on.");
    } else {
      actions.toast("PowerPoint files can be translated. Pick a language.");
      return false;
    }
    useStore.setState({ attachment: null, docAction: "auto", docLangs: [], docSheet: 0 });
    return true;
  }

  if (text.length < 3) return false;
  if (s.outputKind === "business") {
    if (text.length < BUSINESS.ideaMin) {
      actions.toast("Describe the business in a sentence: what it sells, and where.");
      return false;
    }
    businessUi.setup(text.slice(0, BUSINESS.ideaMax));
    return true;
  }
  if (s.outputKind === "project") {
    if (text.length < 10) {
      actions.toast("Describe the goal in a sentence or two, and Jason will plan the steps.");
      return false;
    }
    void projectsUi.plan(text);
    return true;
  }
  const out = s.outputKind === "auto" ? detectOutput(text) : s.outputKind;
  if (out === "image") void docs.image(text, s.imageSize, s.imageQuality, s.imageStyle);
  else if (out === "sheet") void docs.workbook(text);
  else if (out === "slides") void docs.deck(text);
  else if (out === "site") void docs.site(text);
  else if (out === "app") void docs.app(text);
  else if (out === "debate") void docs.debate(text);
  else if (out === "launch") void docs.launch(text);
  else if (out === "commerce") void docs.commerce(text);
  else if (out === "creative") void docs.creative(text);
  else if (out === "onchain") void docs.onchain(text);
  else if (out === "agent") void docs.agent(text);
  else if (out === "game") void docs.game(text);
  else if (out === "support") void docs.support(text);
  else if (out === "finance") void docs.finance(text);
  else if (out === "people") void docs.people(text);
  else if (out === "legal") void docs.legal(text);
  else if (out === "podcast") void docs.podcast(text);
  else if (out === "events") void docs.events(text);
  else if (out === "datadesk") void docs.datadesk(text);
  else if (out === "sales") void docs.sales(text);
  else if (out === "board") void docs.advisors(text);
  else if (out === "research") void docs.research(text);
  else void tasks.run(text);
  return true;
}
