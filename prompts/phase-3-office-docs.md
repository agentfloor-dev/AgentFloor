# Phase 3 — Office documents: Excel, PowerPoint, PDF/Word reading, translation

Read `prompts/00-project-brief.md` first. Phases 1–2 are complete. This prompt is the go-ahead for **Phase 3 only**.

## Goal
The team handles real office files. Sofia analyses spreadsheets and builds new ones, Kenji and Leo build PowerPoint decks, Hana reads PDF/Word documents, and Elena translates text, minutes and documents while keeping their formatting. All file processing happens in the browser.

## Shared upload handling
- A single "Attach file" control on the task input, plus drag-and-drop onto the office. Dropping a file on an employee routes it to them.
- Accepted types: `.xlsx`, `.csv`, `.pdf`, `.docx`, `.pptx` (translation only). Limits:
  - 5 MB per file
  - spreadsheets up to 5,000 rows
  - documents up to 20 pages, text-based only
- Show clear rejection messages: too big, a scanned PDF with no text layer, password-protected, or an unsupported type.
- Files never leave the browser except as extracted text or summaries sent to the gateway, always wrapped in `<user_document>` / `<spreadsheet>` tags.
- A document or spreadsheet job consumes one team-task quota unit.

## 1. Sofia: spreadsheet analysis (accurate numbers)
- Parse with SheetJS (the community edition from the official CDN build) or exceljs in a Web Worker. Let the visitor pick a sheet. Detect the header row and the column types (number, date, text, category).
- Send the LLM only a **profile**: column names and types, row count, a few sample rows, and basic stats per column. Never send the full data.
- **Numbers are computed by code, never guessed by the model.** Sofia answers with an **analysis plan in a small JSON DSL**. The browser executes the plan deterministically and sends the computed results back to Sofia, who writes the narrative.
  - Supported operations: `filter`, `groupBy`, `sum`, `avg`, `min`, `max`, `count`, `distinctCount`, `sort`, `topN`, `percentChange`, `pivot`, `dateBucket` (day/week/month/quarter/year).
  - Validate the plan with zod. Never use `eval`.
- Output:
  - a summary with key findings
  - 1–4 **charts** chosen by Sofia from bar, line, pie or table, rendered with Chart.js in the brand colors
  - a follow-up Q&A box ("Which product grew fastest?") that reuses the profile and the plan executor
- Charts can be downloaded as PNG. The analysis can be downloaded as `.md`, and the computed result tables as `.xlsx`.

## 2. Sofia: create a new spreadsheet
- For tasks like "Make a 3-day event budget" or "Create a duty roster for 10 people", Sofia returns a **workbook spec JSON**: sheets, columns with widths and number formats, rows, **real Excel formulas** (`=SUM(B2:B10)`), a header style, frozen header, and totals rows.
- The browser builds a styled `.xlsx` with exceljs: bold brand-colored header, borders, number and currency formats, and column widths. Show a preview table in the result panel and a Download button.
- Validate formulas so they only reference cells inside the sheet.

## 3. PowerPoint decks (Kenji + Leo)
- A task like "Make a 6-slide pitch deck for…" runs this flow: Leo writes the slide content, Kenji chooses the layout per slide and the visual direction, and Jason reviews.
- The output is a **deck spec JSON**: slides with a layout (`title`, `section`, `bullets`, `two-column`, `quote`, `stats`, `image-placeholder`), a title, bullets, speaker notes, and optional chart data.
- Build the `.pptx` in the browser with **pptxgenjs** using an AgentFloor default theme (brand colors and fonts). Offer 2–3 alternative color themes.
- Image slots show a tasteful placeholder in this phase. In phase 4, Pablo fills them.
- Preview the slides as thumbnails or HTML in the result panel, with Download `.pptx`.
- A "Turn these minutes into slides" button appears on phase-2 minutes.

## 4. Hana: read PDF and Word documents
- Extract text in the browser: pdf.js for PDF (page by page; if a page has almost no text, treat it as scanned and reject it) and mammoth for `.docx`. Keep the page numbers.
- Enforce the 20-page cap.
- Hana works with the **staff model** and gets the document in `<user_document>` tags, marked with `cache_control` so follow-up questions are cheap. Jason receives only Hana's summary or answer, not the full text.
- Capabilities:
  - summary with key points
  - Q&A about the document, citing page numbers
  - combining the document with the task ("Write a status report from this progress doc")
- The visitor can ask follow-up questions in the chat with Hana. The document stays attached for the session.

## 5. Elena: translation that keeps formatting
- **Text and results:** "Translate this into Japanese" on any result, including phase-2 minutes, produces the translated Markdown. She can translate into several languages at once, for example English + Japanese.
- **Documents:**
  - `.docx`: unzip with JSZip, translate the text inside `w:t` runs paragraph by paragraph (send each paragraph's text with its run boundaries so formatting is preserved), then rezip.
  - `.xlsx`: translate string cells only. Never touch formulas or numbers.
  - `.pptx`: translate the text in slide text frames and notes.
- Batch the paragraphs to keep requests efficient. Use the staff model, with the instruction to keep names, numbers, URLs and placeholders unchanged.
- Output the translated file for download with the same name plus a language suffix, for example `report.ja.docx`.
- Cap the translation workload with the same 20-page / 5,000-cell limits.

## Office animation
- Dropping a file shows the employee "Reading the file…".
- Sofia in the glass room shows "Crunching numbers…" and Kenji shows "Designing slides…".
- Elena shows "Translating…" with a small progress counter, for example "Translating… 40%".

## Acceptance criteria
- A sample sales CSV (2,000 rows) produces correct totals and top-N figures, verified against a manual calculation in a unit test. The answers to follow-up questions are numerically correct.
- The "event budget" task downloads an `.xlsx` whose totals are live formulas.
- A 6-slide deck downloads and opens correctly in PowerPoint and Google Slides.
- A 10-page text PDF is summarized with page citations, and a scanned PDF is rejected politely.
- A formatted `.docx` (headings, bold, a table) translated into Japanese keeps its formatting.
- No file content is stored server-side, and only profiles or extracted text are sent.

## Out of scope
OCR of scanned documents, editing existing workbooks in place, cleaning messy spreadsheets, Pablo's images inside slides (phase 4).
