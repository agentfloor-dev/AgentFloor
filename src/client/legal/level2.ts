// Legal Desk level 2 in the browser: the signed PDF with its signatures and certificate page, the redline as a
// Word file with real tracked changes and comments, and the deal room ZIP with everything for one deal.
import PizZip from "pizzip";
import { icsCalendar } from "../../shared/commerce";
import { contractMarkdown, letterMarkdown, reviewMarkdown, sortClauses, termsPageHtml, type LegalKit } from "../../shared/legal";
import { compareScan, dueEvents, dueList, kitPolicy, REDLINE_PACKAGE, redlineEmailText, redlineParts, scanMarkdown, signStage, type Change, type SignedCopy } from "../../shared/legalplus";
import { api } from "../api";
import { imagesToPdf, PDF_PAGE, pdfPages } from "../export/branded";
import { markdownToDocx } from "../meeting/docx";

/** a file name from a title, cut at a word (never in the middle of one) */
export const slugOf = (s: string) => {
  const f = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (f.length > 40 ? f.slice(0, 41).replace(/-[^-]*$/, "") || f.slice(0, 40) : f) || "contract";
};
const utc = (s: number | null) => (s ? `${new Date(s * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : "–");
const FONT = "Inter, system-ui, sans-serif";
const MONO = "ui-monospace, Menlo, monospace";
const DISPLAY = "'Space Grotesk', Inter, system-ui, sans-serif";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}
function wrapText(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/(\s+)/)) {
    if (g.measureText(cur + w).width > max && cur.trim()) {
      out.push(cur.trim());
      cur = w.trimStart();
    } else cur += w;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/** a long unbroken string (the fingerprint) cut into lines that fit */
function chop(g: CanvasRenderingContext2D, s: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const ch of s) {
    if (g.measureText(cur + ch).width > max) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  return cur ? [...out, cur] : out;
}

/** The last page of a signed contract: each signature, then the certificate of signing. */
async function signaturePage(copy: SignedCopy, id: string): Promise<HTMLCanvasElement> {
  const { width: PW, height: PH, margin: M } = PDF_PAGE;
  const cv = document.createElement("canvas");
  cv.width = PW;
  cv.height = PH;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, PW, PH);
  let y = 110;
  g.fillStyle = "#14532D";
  g.font = `700 40px ${DISPLAY}`;
  g.fillText("Signatures", M, y);
  y += 40;
  const colW = (PW - 2 * M - 40) / 2;
  const signers = copy.doc.signers.map((s, i) => ({ role: s.role, sig: copy.signers.find((x) => x.idx === i) }));
  for (let i = 0; i < signers.length; i++) {
    const x = M + (i % 2) * (colW + 40);
    const top = y + Math.floor(i / 2) * 230;
    const s = signers[i];
    if (s.sig?.signature) {
      const im = await loadImage(s.sig.signature);
      if (im) {
        const h = 110, w = Math.min(colW, (im.naturalWidth / Math.max(1, im.naturalHeight)) * h);
        g.drawImage(im, x, top + 130 - h, w, h);
      }
    }
    g.strokeStyle = "#13201A";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, top + 140);
    g.lineTo(x + colW, top + 140);
    g.stroke();
    g.fillStyle = "#13201A";
    g.font = `700 24px ${FONT}`;
    g.fillText(s.sig?.name || "Not signed", x, top + 172);
    g.fillStyle = "#64748B";
    g.font = `500 19px ${FONT}`;
    g.fillText(`${s.role} · ${utc(s.sig?.signedAt ?? null)}`, x, top + 200);
  }
  y += Math.ceil(signers.length / 2) * 230 + 40;
  // the certificate
  g.strokeStyle = "#14532D";
  g.lineWidth = 3;
  const boxTop = y;
  y += 56;
  g.fillStyle = "#14532D";
  g.font = `700 30px ${DISPLAY}`;
  g.fillText("Certificate of signing", M + 30, y);
  y += 40;
  const kv: [string, string][] = [
    ["Contract", `${copy.doc.title} (${id})`],
    ["Sent by", `${copy.doc.from}, ${utc(copy.createdAt)}`],
    ["Completed", copy.doneAt ? utc(copy.doneAt) : `Not yet: ${copy.signers.length} of ${copy.doc.signers.length} signed`],
  ];
  for (const [k, v] of kv) {
    g.fillStyle = "#64748B";
    g.font = `700 17px ${FONT}`;
    g.fillText(k.toUpperCase(), M + 30, y);
    g.fillStyle = "#13201A";
    g.font = `500 20px ${FONT}`;
    for (const l of wrapText(g, v, PW - 2 * M - 260)) {
      g.fillText(l, M + 230, y);
      y += 30;
    }
    y += 6;
  }
  g.fillStyle = "#64748B";
  g.font = `700 17px ${FONT}`;
  g.fillText("FINGERPRINT", M + 30, y);
  g.fillStyle = "#13201A";
  g.font = `600 18px ${MONO}`;
  for (const l of chop(g, `SHA-256 ${copy.hash}`, PW - 2 * M - 260)) {
    g.fillText(l, M + 230, y);
    y += 28;
  }
  y += 18;
  const cols = [M + 30, M + 330, M + 560, M + 790];
  g.fillStyle = "#64748B";
  g.font = `700 16px ${FONT}`;
  ["SIGNER", "OPENED", "SIGNED", "NETWORK · BROWSER"].forEach((h, i) => g.fillText(h, cols[i], y));
  y += 14;
  for (const s of signers) {
    g.strokeStyle = "#E5EBE7";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(M + 30, y);
    g.lineTo(PW - M - 30, y);
    g.stroke();
    y += 30;
    g.fillStyle = "#13201A";
    g.font = `700 18px ${FONT}`;
    g.fillText((s.sig?.name || "–").slice(0, 26), cols[0], y);
    g.font = `500 17px ${FONT}`;
    g.fillText(utc(s.sig?.openedAt ?? null), cols[1], y);
    g.fillText(utc(s.sig?.signedAt ?? null), cols[2], y);
    g.fillText(s.sig?.network || "–", cols[3], y);
    g.fillStyle = "#64748B";
    g.fillText(s.role.slice(0, 30), cols[0], y + 26);
    g.fillText((s.sig?.device || "").slice(0, 26), cols[3], y + 26);
    y += 46;
  }
  y += 22;
  g.fillStyle = "#64748B";
  g.font = `500 16px ${FONT}`;
  for (const l of wrapText(g, "Each signer opened a private link, read the contract, typed their name, drew a signature and agreed to sign electronically. The fingerprint is the SHA-256 of the title and the text exactly as shown on the signing page: any change to the text changes it. The network column is a one-way fingerprint, never the address. Made with Legal Desk at AgentFloor, which isn't a party to the contract and doesn't give legal advice.", PW - 2 * M - 60)) {
    g.fillText(l, M + 30, y);
    y += 24;
  }
  y += 20;
  g.strokeStyle = "#14532D";
  g.lineWidth = 3;
  g.strokeRect(M, boxTop, PW - 2 * M, y - boxTop);
  return cv;
}

/** The signed contract as a PDF: the text as signed, then the signatures and the certificate. */
export async function signedPdf(copy: SignedCopy, id: string): Promise<Blob> {
  const pages = await pdfPages({ title: copy.doc.title, markdown: `# ${copy.doc.title}\n\n${copy.doc.body}` });
  return imagesToPdf([...pages, await signaturePage(copy, id)]);
}

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** The contract with Declan's changes as tracked changes (Accept or Reject in Word) and his reasons as comments. */
export function redlineDocx(text: string, changes: Change[], title: string): { blob: Blob; placed: number; unplaced: number } {
  const parts = redlineParts(text, changes, { author: "Declan (Legal Desk, AgentFloor)", date: new Date().toISOString(), title });
  const zip = new PizZip();
  zip.file("[Content_Types].xml", REDLINE_PACKAGE.contentTypes);
  zip.file("_rels/.rels", REDLINE_PACKAGE.rels);
  zip.file("word/_rels/document.xml.rels", REDLINE_PACKAGE.docRels);
  zip.file("word/styles.xml", REDLINE_PACKAGE.styles);
  zip.file("word/settings.xml", REDLINE_PACKAGE.settings);
  zip.file("word/comments.xml", parts.comments);
  zip.file("word/document.xml", parts.document);
  return { blob: zip.generate({ type: "blob", mimeType: DOCX_MIME }) as Blob, placed: parts.placed, unplaced: parts.unplaced.length };
}

/** Everything for one deal in one ZIP: the contract, the signed copies with certificates, the reviews, the
 *  redlines and their emails, the dates for a calendar, the privacy scan and the site's terms, the letter. */
export async function dealRoomZip(kit: LegalKit, business: string): Promise<{ blob: Blob; files: string[] }> {
  const zip = new PizZip();
  const files: string[] = [];
  const add = async (path: string, data: Blob | string) => {
    zip.file(path, typeof data === "string" ? data : new Uint8Array(await data.arrayBuffer()));
    files.push(path);
  };
  if (kit.contract) await add(`1-contract/${slugOf(kit.contract.title)}.docx`, markdownToDocx(`# ${kit.contract.title}\n\n${contractMarkdown(kit.contract).replace(/^### .*\n/, "")}`));
  for (const s of kit.signs ?? []) {
    if (signStage(s.track).stage !== "done") continue;
    try {
      const { copy } = await api.esignCopy(s.id, s.token);
      await add(`2-signed/${slugOf(s.title)}-signed.pdf`, await signedPdf(copy, s.id));
    } catch {
      /* expired or deleted: the rest of the room still goes out */
    }
  }
  for (const d of kit.docs) {
    if (!d.review) continue;
    const base = slugOf(d.file.replace(/\.[a-z0-9]+$/i, ""));
    await add(`3-reviews/${base}-review.docx`, markdownToDocx(`# Contract review: ${d.file}\n\n${reviewMarkdown({ ...d.review, clauses: sortClauses(d.review.clauses) })}\n\n*Names, contacts and numbers were taken out in the browser before the review. General information, not legal advice.*`));
    if (d.redline) {
      await add(`4-redlines/${base}-redline.docx`, redlineDocx(d.text, d.redline.changes, `Redline: ${d.review.title || d.file}`).blob);
      await add(`4-redlines/${base}-email.txt`, redlineEmailText(d.redline));
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  const due = dueList(kit.docs, today, 730);
  if (due.length) {
    await add("5-dates/contract-dates.ics", icsCalendar(dueEvents(due)));
    await add("5-dates/contract-dates.csv", ["Date,What,Contract,Note", ...due.map((d) => [d.date, d.what, d.file, d.note].map((x) => `"${x.replace(/"/g, '""')}"`).join(","))].join("\n"));
  }
  if (kit.scan) {
    const p = kitPolicy(kit.terms);
    const against = kit.scan.policyText ? "the site's own privacy page" : p ? "Lorenzo's privacy policy" : "no policy";
    await add("6-privacy/site-scan.md", scanMarkdown(kit.scan, compareScan(kit.scan, kit.scan.policyText || p?.policy || "", kit.scan.policyText ? "" : p?.cookies ?? ""), against));
  }
  if (kit.terms) await add("6-privacy/terms-and-privacy.html", termsPageHtml(kit.terms, business));
  if (kit.letter) await add(`7-letter/${slugOf(kit.letter.subject || kit.letter.kind || "letter")}.docx`, markdownToDocx(`# ${kit.letter.subject || kit.letter.kind}\n\n${letterMarkdown(kit.letter)}`));
  const readme = [
    `Deal room: ${business}`,
    `Made with Legal Desk at AgentFloor on ${today}.`,
    "",
    "What's inside:",
    ...files.map((f) => `- ${f}`),
    "",
    "Redlines open in Word with track changes on: Accept or Reject each change, and read Declan's reason in the comment beside it.",
    "Signed PDFs end with the signatures and the certificate of signing (who signed, when, and the document's fingerprint).",
    "The dates file adds every deadline to your calendar; the last day to give notice is worked out from the end date and the notice period.",
    "",
    "General information, not legal advice. Have contracts checked by a lawyer where you are.",
  ].join("\n");
  zip.file("README.txt", readme);
  return { blob: zip.generate({ type: "blob", mimeType: "application/zip" }) as Blob, files: ["README.txt", ...files] };
}
