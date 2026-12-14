import { useEffect, useMemo, useState } from "react";
import { ReviewBar } from "./ReviewBar";
import { approval } from "../trust/approval";
import { askForChanges } from "./ResultExtras";
import { DailyChallenge } from "./DailyChallenge";
import { ContestCard } from "./ContestCard";
import { QuestCard } from "../firstday/QuestCard";
import { LIMITS } from "../../shared/api";
import { TEAM, type EmployeeId } from "../../shared/team";
import { markdownToPlainText, renderMarkdown, slugify } from "../markdown";
import type { OfficeScene } from "../office/scene";
import type { TaskRunner } from "../orchestrator";
import { deleteRecipe, EXAMPLE_TASKS, loadRecipes, saveRecipe, type Recipe } from "../recipes";
import { SharedRecipes, ShareRecipeButton } from "./SharedRecipes";
import { actions, useStore, type Tab } from "../store";
import { Avatar, StatusDot } from "./bits";
import { MeetingActions } from "./MeetingActions";
import { DocExtras, TranslateResult } from "./DocExtras";
import { authorOf, startThreadAbout } from "../chatapp/conversations";
import { planUi, usePlan } from "../plan";
import { AttachmentChip, AttachButton } from "./Attachment";
import { VoiceButton } from "./VoiceButton";
import { ResultExtras } from "./ResultExtras";
import { ProfileHint } from "./ProfilePanel";
import { downloadPdf, downloadWord } from "../export/branded";
import { runComposer } from "../docs/route";
import { services } from "../services";
import { IMAGE_SIZES, IMAGE_STYLES, type ImageQuality, type ImageSize, type ImageStyle } from "../../shared/images";
import { useShares } from "../share/share";
import { showsUi, useShows } from "../podcast/shows";
import { boothUi, useBooth } from "../podcast/booth";
import { NextUp } from "./PodcastExtras";
import { PLAYBOOKS, runPlaybook, usePlaybook } from "../playbooks/playbooks";
import { filesUi } from "../files/ui";
import { displayPath } from "../files/fs";
import { rewardsUi } from "./Rewards";
import { TaskTray } from "./Floor5Pass";

export function Composer({ runner }: { runner: TaskRunner | null }) {
  const running = useStore((s) => s.running);
  const meetingOpen = useStore((s) => s.meeting !== null);
  const quota = useStore((s) => s.quota);
  const [task, setTask] = useState("");
  // text handed to the composer from elsewhere (a gallery remix)
  const draft = useStore((s) => s.draft);
  useEffect(() => {
    if (draft === null) return;
    setTask(draft.slice(0, LIMITS.taskChars));
    useStore.setState({ draft: null });
  }, [draft]);
  const [recipes, setRecipes] = useState<Recipe[]>(loadRecipes);
  const [showRecipes, setShowRecipes] = useState(false);
  const [recipeTab, setRecipeTab] = useState<"mine" | "shared">("mine");
  const [naming, setNaming] = useState<string | null>(null);
  const examples = useMemo(() => [...EXAMPLE_TASKS].sort(() => Math.random() - 0.5).slice(0, 3), []);
  const left = quota ? Math.max(0, quota.limits.task - quota.used.task) : null;

  const attachment = useStore((s) => s.attachment);
  const webPage = useStore((s) => s.webPage);
  const outputKind = useStore((s) => s.outputKind);
  const imageSize = useStore((s) => s.imageSize);
  const imageQuality = useStore((s) => s.imageQuality);
  const imageStyle = useStore((s) => s.imageStyle);
  const checkPlan = usePlan((s) => s.on);
  const imageMode = outputKind === "image" && !attachment;
  const imgLeft = quota ? Math.max(0, quota.limits.image - quota.used.image) : null;
  const siteMode = outputKind === "site" && !attachment;
  const siteLeft = quota ? Math.max(0, (quota.limits.site ?? 1) - (quota.used.site ?? 0)) : null;
  const appMode = outputKind === "app" && !attachment;
  const appLeft = quota ? Math.max(0, (quota.limits.app ?? 1) - (quota.used.app ?? 0)) : null;
  // Commerce Desk also takes a product or review spreadsheet
  const commerceMode = outputKind === "commerce" && (!attachment || attachment.kind === "sheet");
  const comLeft = quota ? Math.max(0, (quota.limits.commerce ?? 1) - (quota.used.commerce ?? 0)) : null;
  const creativeMode = outputKind === "creative" && !attachment;
  const crLeft = quota ? Math.max(0, (quota.limits.creative ?? 1) - (quota.used.creative ?? 0)) : null;
  // Finance Desk reads a bank or payment export (in the browser), or works from what you type
  const financeMode = outputKind === "finance" && (!attachment || attachment.kind === "sheet");
  const finLeft = quota ? Math.max(0, (quota.limits.finance ?? 1) - (quota.used.finance ?? 0)) : null;
  // People Desk can read a job description, handbook or notes (a PDF or Word file) as context
  const peopleMode = outputKind === "people" && (!attachment || attachment.kind === "doc");
  const pplLeft = quota ? Math.max(0, (quota.limits.people ?? 1) - (quota.used.people ?? 0)) : null;
  // Legal Desk can read a contract you were sent (a PDF or Word file): names and numbers are taken out in the browser first
  const legalMode = outputKind === "legal" && (!attachment || attachment.kind === "doc");
  const lglLeft = quota ? Math.max(0, (quota.limits.legal ?? 1) - (quota.used.legal ?? 0)) : null;
  // Podcast Studio works from a topic, a link or a PDF (a new show, or the next episode of one made in this browser)
  const podcastMode = outputKind === "podcast" && (!attachment || attachment.kind === "doc");
  const asGuest = useBooth((b) => b.wanted);
  const podLeft = quota ? Math.max(0, (quota.limits.podcast ?? 1) - (quota.used.podcast ?? 0)) : null;
  const shows = useShows((s) => s.shows);
  const showPick = useShows((s) => s.pick);
  // Events Desk plans from what you type (the event page is published from the kit)
  const eventsMode = outputKind === "events" && !attachment;
  const evLeft = quota ? Math.max(0, (quota.limits.events ?? 1) - (quota.used.events ?? 0)) : null;
  // Data Desk needs a spreadsheet: it's read, tidied and added up in the browser
  const dataMode = outputKind === "datadesk" && (!attachment || attachment.kind === "sheet");
  const dataLeft = quota ? Math.max(0, (quota.limits.datadesk ?? 1) - (quota.used.datadesk ?? 0)) : null;
  const onchainMode = outputKind === "onchain" && !attachment;
  const ocLeft = quota ? Math.max(0, (quota.limits.onchain ?? 1) - (quota.used.onchain ?? 0)) : null;
  const canRun =
    !!runner &&
    !running &&
    !meetingOpen &&
    (imageMode ? imgLeft !== 0 : siteMode ? siteLeft !== 0 : appMode ? appLeft !== 0 : commerceMode ? comLeft !== 0 : creativeMode ? crLeft !== 0 : onchainMode ? ocLeft !== 0 : financeMode ? finLeft !== 0 : peopleMode ? pplLeft !== 0 : legalMode ? lglLeft !== 0 : podcastMode ? podLeft !== 0 : eventsMode ? evLeft !== 0 : dataMode ? dataLeft !== 0 && !!attachment : left !== 0) &&
    (task.trim().length >= 3 || !!attachment);
  const run = (text = task) => {
    if (!runner || running || meetingOpen) return;
    if (runComposer(text)) setTask("");
  };

  return (
    <section className="composer" data-tour="composer" aria-label="Assign a task">
      <label htmlFor="task" className="composer-label">{dataMode ? "Ask Data Desk for a data kit" : eventsMode ? "Ask Events Desk for an event kit" : podcastMode ? "Ask Podcast Studio for an episode" : legalMode ? "Ask Legal Desk for a legal kit" : peopleMode ? "Ask People Desk for a people kit" : imageMode ? "Ask Pablo for an image" : siteMode ? "Ask Ravi for a website" : appMode ? "Ask App Studio for an app" : outputKind === "launch" && !attachment ? "Ask Launch Studio for a launch kit" : commerceMode ? "Ask Commerce Desk for a store kit" : creativeMode ? "Ask Creative Studio for a video kit" : onchainMode ? "Ask Onchain Desk for a chain kit" : financeMode ? "Ask Finance Desk for a finance kit" : outputKind === "research" && !attachment ? "Ask Hana for deep research" : outputKind === "debate" && !attachment ? "Give the team a topic to discuss" : outputKind === "business" && !attachment ? "Start a business with the whole office" : "Assign a task to Jason"}</label>
      <TaskTray />
      <div className="composer-input">
      <textarea
        id="task"
        rows={3}
        maxLength={LIMITS.taskChars}
        value={task}
        placeholder={
          dataMode && attachment
            ? "What do you want to know from this file? (optional) e.g. “Which products are growing, and which region should we push next month?”"
            : dataMode
            ? "Attach a CSV or Excel file (the paperclip): Data Desk tidies it and works out every number in your browser. Only totals go to the team."
            : commerceMode && attachment
            ? "Tell Commerce Desk about the shop (optional): where you sell, who buys, what's not working"
            : financeMode && attachment
            ? "Tell Finance Desk about the business (optional): what you sell, where you're based, what worries you"
            : legalMode && attachment
            ? "Tell Legal Desk about the deal (optional): which side you are on, what worries you. Names and numbers are taken out of the contract in your browser first."
            : eventsMode
            ? "Tell Events Desk about your event. e.g. “A meetup for 40 indie game makers in Austin on a Thursday evening in January, with two short talks and pizza”"
            : podcastMode && attachment
            ? "What should the episode take from this file? (optional) Nina and Max talk it through and say where each idea comes from."
            : podcastMode
            ? showPick
              ? "What's the next episode about? e.g. “How to price your first product”. Quinn keeps the show's format; Nina and Max record it."
              : "Give Podcast Studio a topic for a new show, or paste a link to make the episode from. e.g. “A show for new bakery owners: episode 1, getting your first ten regulars”. You get a whole episode, a cover, a season plan and an RSS feed."
            : legalMode
            ? "Tell Legal Desk what you need. e.g. “A freelance contract for a logo job for a bakery, $1,200, half up front”, or attach a contract you were sent to have it reviewed."
            : peopleMode && attachment
            ? "Tell People Desk about the role (optional): the job, the team, where, the pay range"
            : peopleMode
            ? "Describe the role you're hiring for. e.g. “Our first designer: a junior product designer for a 6-person studio in Denver, hybrid, $60–70k”. Screen CVs in the kit afterwards."
            : financeMode
            ? "Attach a bank or payment export (CSV or Excel) for real figures, or describe the business. e.g. “A two-person design studio in Denver, paid by invoice, a few software subscriptions”"
            : attachment
            ? "What should the team do with this file? (optional)"
            : imageMode
              ? "Describe the image… e.g. “A cozy bakery storefront at sunrise, watercolor style”"
              : siteMode
                ? "Describe the website… e.g. “A one-page site for my coffee shop in Lisbon with menu, hours and contact”"
                : appMode
                  ? "Describe the app… e.g. “A habit tracker where I add habits, check them off daily and see my streaks”"
                  : outputKind === "business"
                    ? "Your business in a sentence. e.g. “A candle shop in Austin, selling online first, $24 candles”. Jason writes the brief, then every desk builds its part."
                  : outputKind === "launch"
                    ? "What are you launching? e.g. “A weekend croissant box from our bakery in Portland, pre-order online, pick up Saturday”"
                  : outputKind === "support"
                    ? "Tell Support Desk about your business, and paste customer messages if you have some. e.g. “We sell handmade ceramic mugs online, ship in the US, returns within 30 days”"
                  : outputKind === "sales"
                    ? "Who do you sell to? e.g. “Independent coffee roasters in the US that sell online, for our packaging design service”"
                  : outputKind === "board"
                    ? "What's the idea? e.g. “A subscription box of local snacks for remote teams, $39 a month”"
                  : outputKind === "game"
                    ? "Describe your game… e.g. “A cat catches falling fish and dodges pickles, three levels, cute pastel pixel art”"
                  : outputKind === "agent"
                    ? "What should your agent do? e.g. “A friendly assistant that answers questions about our yoga studio's classes and books trial sessions”"
                  : outputKind === "onchain"
                    ? "Paste a token, wallet or transaction on any chain, and what you want to know. e.g. “Is this token on Base safe to hold? 0x…”"
                  : outputKind === "creative"
                    ? "What's the video about? e.g. “A 30-second reel showing how we hand-pour our soy candles, for Instagram”"
                  : outputKind === "commerce"
                    ? "What do you sell? e.g. “Handmade soy candles in six scents, sold on Instagram and one marketplace, shipped from home”"
                  : outputKind === "debate"
                    ? "What should the team discuss? e.g. “Should our café open a second shop or start delivery first?”"
              : "Assign a task to Jason… e.g. “Write a launch plan for my bakery”"
        }
        onChange={(e) => setTask(e.target.value)}
        onFocus={() => useStore.getState().sheetMin && useStore.setState({ sheetMin: false })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            run();
          }
        }}
      />
      <VoiceButton disabled={running} onText={(t) => setTask((cur) => (cur.trim() ? `${cur.trim()} ${t}` : t).slice(0, LIMITS.taskChars))} />
      </div>
      {attachment && <AttachmentChip />}
      {webPage && !attachment && (
        <div className="attachment web-page-chip">
          <span aria-hidden="true">🌐</span>
          <div>
            <b>{webPage.selection ? "Selection from " : ""}{webPage.title || webPage.url}</b>
            <span className="muted small">From your browser · goes with this task</span>
          </div>
          <button type="button" className="icon-btn" aria-label="Remove the page" onClick={() => useStore.setState({ webPage: null })}>×</button>
        </div>
      )}
      <div className="composer-row">
        <div className="composer-tools">
          <AttachButton />
          {!attachment && (
            <label className="output-select">
              <span className="sr-only">Output type</span>
              <select value={outputKind} onChange={(e) => useStore.setState({ outputKind: e.target.value as typeof outputKind })} title="What should the team deliver?">
                <option value="auto">Output: auto</option>
                <option value="text">Document</option>
                <option value="research">Deep research (Hana)</option>
                <option value="sheet">Spreadsheet (.xlsx)</option>
                <option value="slides">Slides (.pptx)</option>
                <option value="image">Image (Pablo)</option>
                <option value="site">Website (Ravi)</option>
                <option value="app">App (App Studio)</option>
                <option value="launch">Launch kit (Launch Studio)</option>
                <option value="commerce">Store kit (Commerce Desk)</option>
                <option value="creative">Video kit (Creative Studio)</option>
                <option value="onchain">Chain kit (Onchain Desk)</option>
                <option value="agent">Agent kit (Agent Studio)</option>
                <option value="game">Game (Game Studio)</option>
                <option value="support">Support kit (Support Desk)</option>
                <option value="finance">Finance kit (Finance Desk)</option>
                <option value="people">People kit (People Desk)</option>
                <option value="legal">Legal kit (Legal Desk)</option>
                <option value="podcast">Podcast episode (Podcast Studio)</option>
                <option value="events">Event kit (Events Desk)</option>
                <option value="datadesk">Data kit (Data Desk, from a spreadsheet)</option>
                <option value="sales">Target companies (sales desk)</option>
                <option value="board">Board of Advisors (stress-test an idea)</option>
                <option value="debate">Team meeting (watch them discuss)</option>
                <option value="project">Project (step by step)</option>
                <option value="business">Start a business (the whole office)</option>
              </select>
            </label>
          )}
          {podcastMode && shows.length > 0 && (
            <label className="output-select">
              <span className="sr-only">Which show</span>
              <select value={showPick} onChange={(e) => showsUi.pick(e.target.value)} title="A new show, or the next episode of one of yours">
                <option value="">A new show</option>
                {shows.map((s) => (
                  <option key={s.id} value={s.id}>Next episode of “{s.title.slice(0, 40)}”</option>
                ))}
              </select>
            </label>
          )}
          {podcastMode && (
            <label className="output-select">
              <span className="sr-only">Who's on the episode</span>
              <select value={asGuest ? "guest" : "hosts"} onChange={(e) => boothUi.want(e.target.value === "guest")} title="Be the guest: Nina and Max ask, you answer into your mic">
                <option value="hosts">Nina and Max</option>
                <option value="guest">Nina, Max and you (you're the guest)</option>
              </select>
            </label>
          )}
          {podcastMode && showPick && <NextUp id={showPick} onUse={(t) => setTask(t)} />}
          {attachment?.kind === "sheet" && !financeMode && (
            <label className="output-select">
              <span className="sr-only">What to do with the spreadsheet</span>
              <select value={outputKind === "commerce" || outputKind === "datadesk" ? outputKind : "auto"} onChange={(e) => useStore.setState({ outputKind: e.target.value === "commerce" || e.target.value === "datadesk" ? e.target.value : "auto" })} title="What should the team do with the spreadsheet?">
                <option value="auto">Sofia analyses it</option>
                <option value="datadesk">Data kit: charts, what changed, a dashboard (Data Desk)</option>
                <option value="commerce">Store kit from these products (Commerce Desk)</option>
              </select>
            </label>
          )}
          {imageMode && (
            <>
              <label className="output-select">
                <span className="sr-only">Image size</span>
                <select value={imageSize} onChange={(e) => useStore.setState({ imageSize: e.target.value as ImageSize })} title="Image size">
                  {(Object.keys(IMAGE_SIZES) as ImageSize[]).map((k) => (
                    <option key={k} value={k}>{IMAGE_SIZES[k].label}</option>
                  ))}
                </select>
              </label>
              <label className="output-select">
                <span className="sr-only">Image style</span>
                <select value={imageStyle} onChange={(e) => useStore.setState({ imageStyle: e.target.value as ImageStyle })} title="Style">
                  {(Object.keys(IMAGE_STYLES) as ImageStyle[]).map((k) => (
                    <option key={k} value={k}>{IMAGE_STYLES[k].label}</option>
                  ))}
                </select>
              </label>
              <label className="output-select">
                <span className="sr-only">Image quality</span>
                <select value={imageQuality} onChange={(e) => useStore.setState({ imageQuality: e.target.value as ImageQuality })} title="Quality">
                  <option value="fast">Fast</option>
                  <option value="high">High quality</option>
                </select>
              </label>
            </>
          )}
          {outputKind === "auto" && !attachment && (
            <label className="check-plan small" title="Jason shows you who does what before the team starts, and you can change it">
              <input type="checkbox" checked={checkPlan} onChange={(e) => planUi.setOn(e.target.checked)} /> Check Jason's plan first
            </label>
          )}
          <button type="button" className="btn ghost small" aria-expanded={showRecipes} onClick={() => setShowRecipes((v) => !v)}>
            Recipes
          </button>
          <button
            type="button"
            className="btn ghost small"
            disabled={task.trim().length < 3}
            onClick={() => setNaming(task.slice(0, 40))}
          >
            Save as recipe
          </button>
        </div>
        {running && runner?.active ? (
          <button type="button" className="btn danger" onClick={() => runner?.cancel()}>Cancel</button>
        ) : (
          <button type="button" className="btn primary" disabled={!canRun} onClick={() => run()}>
            {running ? "Team is busy…" : imageMode ? "Give to Pablo" : appMode ? "Give to App Studio" : outputKind === "launch" && !attachment ? "Give to Launch Studio" : commerceMode ? "Give to Commerce Desk" : creativeMode ? "Give to Creative Studio" : onchainMode ? "Give to Onchain Desk" : financeMode ? "Give to Finance Desk" : peopleMode ? "Give to People Desk" : legalMode ? "Give to Legal Desk" : podcastMode ? "Give to Podcast Studio" : eventsMode ? "Give to Events Desk" : dataMode ? "Give to Data Desk" : outputKind === "debate" && !attachment ? "Call the meeting" : outputKind === "business" && !attachment ? "Give to the whole office" : "Give to Jason"}
          </button>
        )}
      </div>
      {imageMode && imgLeft !== null ? (
        <p className="muted small">
          {imgLeft > 0
            ? `${imgLeft} of ${quota!.limits.image} free images left today. Pablo doesn't draw real people or real brand logos.`
            : "Out of images today. Pablo will be back with fresh paint tomorrow!"}
        </p>
      ) : appMode && appLeft !== null ? (
        <p className="muted small">
          {quota?.owner
            ? "👑 Owner mode: unlimited apps. A build takes the ten of them a few minutes."
            : appLeft > 0
              ? `${appLeft} of ${quota!.limits.app ?? 1} App Studio build${(quota!.limits.app ?? 1) > 1 ? "s" : ""} left today. Ten engineers, a few minutes: you get a clickable prototype, the full code and a spec.`
              : "Today's App Studio build is used. The studio opens again tomorrow!"}
          <span className="bring-code">
            <label className={`btn small ghost ${running ? "disabled" : ""}`} title="Ada and Bruno review a project you built elsewhere: findings, a fix plan, and the CI and Docker files it's missing. Uses one task. node_modules, build output and secrets (.env, keys) are never read.">
              Or bring your own code (.zip)
              <input
                type="file"
                accept=".zip,application/zip"
                hidden
                disabled={running}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void services.docs?.bringCode(f, task.trim());
                }}
              />
            </label>
            <span>Ada reviews it, Bruno adds CI. The box above becomes your note to Ada.</span>
          </span>
        </p>
      ) : creativeMode && crLeft !== null ? (
        <p className="muted small">
          {quota?.owner
            ? "👑 Owner mode: unlimited video kits."
            : crLeft > 0
              ? `${crLeft} video kit${crLeft > 1 ? "s" : ""} left today. Five people write the concept, a timed script, the storyboard, the thumbnail (painted by Pablo, using one of today's images) and the audio.`
              : "Today's video kit is used. Creative Studio opens again tomorrow!"}
        </p>
      ) : commerceMode && comLeft !== null ? (
        <p className="muted small">
          {quota?.owner
            ? "👑 Owner mode: unlimited store kits."
            : comLeft > 0
              ? `${comLeft} store kit${comLeft > 1 ? "s" : ""} left today. Six people write the plan, listings, prices, replies, stock and reviews. Attach a product or review spreadsheet and the figures are worked out by code.`
              : "Today's store kit is used. Commerce Desk opens again tomorrow!"}
        </p>
      ) : left !== null && (
        <p className="muted small">
          {quota?.owner ? "👑 Owner mode: unlimited tasks" : left > 0 ? `${left} of ${quota!.limits.task} free team tasks left today` : "No free team tasks left today. Chat with the team, or come back tomorrow!"}
        </p>
      )}
      <ProfileHint />
      {naming !== null && (
        <form
          className="name-recipe"
          onSubmit={(e) => {
            e.preventDefault();
            setRecipes(saveRecipe(naming, task));
            setNaming(null);
            actions.toast("Recipe saved in this browser.");
          }}
        >
          <label htmlFor="recipe-name" className="sr-only">Recipe name</label>
          <input id="recipe-name" autoFocus maxLength={60} value={naming} onChange={(e) => setNaming(e.target.value)} placeholder="Recipe name" />
          <button type="submit" className="btn small primary">Save</button>
          <button type="button" className="btn small ghost" onClick={() => setNaming(null)}>Cancel</button>
        </form>
      )}
      {showRecipes && (
        <div className="seg recipe-tabs" role="tablist" aria-label="Recipes">
          <button type="button" role="tab" aria-selected={recipeTab === "mine"} aria-pressed={recipeTab === "mine"} onClick={() => setRecipeTab("mine")}>Yours and ready-made</button>
          <button type="button" role="tab" aria-selected={recipeTab === "shared"} aria-pressed={recipeTab === "shared"} onClick={() => setRecipeTab("shared")}>Shared by visitors</button>
        </div>
      )}
      {showRecipes && recipeTab === "shared" && (
        <SharedRecipes
          onKept={setRecipes}
          onUse={(t) => {
            setTask(t);
            setShowRecipes(false);
            run(t);
          }}
        />
      )}
      {showRecipes && recipeTab === "mine" && <Playbooks onRun={() => setShowRecipes(false)} />}
      {showRecipes && recipeTab === "mine" && (
        <ul className="recipe-list">
          {recipes.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="recipe-run"
                disabled={running}
                onClick={() => {
                  setTask(r.task);
                  setShowRecipes(false);
                  run(r.task);
                }}
              >
                <b>{r.name}</b>
                <span>{r.task}</span>
              </button>
              {!r.builtIn && (
                <div className="sr-actions">
                  <ShareRecipeButton r={r} onChange={setRecipes} />
                  <button type="button" className="icon-btn" aria-label={`Delete recipe ${r.name}`} onClick={() => setRecipes(deleteRecipe(r.id))}>
                    ×
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!showRecipes && <QuestCard />}
      {!showRecipes && <ContestCard />}
      {!showRecipes && <DailyChallenge />}
      {!task && !showRecipes && (
        <div className="examples">
          {examples.map((ex) => (
            <button key={ex} type="button" className="chip" onClick={() => setTask(ex)}>
              {ex}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Ready-made recipes: one idea, several divisions in order. */
function Playbooks({ onRun }: { onRun: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [idea, setIdea] = useState("");
  const running = useStore((s) => s.running);
  const pb = usePlaybook((s) => s.running);
  return (
    <div className="playbooks">
      <p className="playbooks-h">Ready-made recipes</p>
      {pb && <p className="notice small">Working through a recipe: step {pb.step} of {pb.of}.</p>}
      <div className="playbook-grid">
        {PLAYBOOKS.map((p) => (
          <div key={p.id} className={`playbook ${open === p.id ? "on" : ""}`}>
            <button type="button" className="playbook-head" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id}>
              <b>{p.name}</b>
              <span>{p.blurb}</span>
              <span className="muted small">{p.steps.map((st) => st.label).join(" → ")}</span>
            </button>
            {open === p.id && (
              <form
                className="playbook-go"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (idea.trim().length < 3) return;
                  onRun();
                  void runPlaybook(p, idea.trim());
                  setIdea("");
                }}
              >
                <input value={idea} maxLength={400} placeholder={p.placeholder} onChange={(e) => setIdea(e.target.value)} autoFocus aria-label="Your idea" />
                <button type="submit" className="btn small primary" disabled={running || !!pb || idea.trim().length < 3}>
                  Start
                </button>
              </form>
            )}
          </div>
        ))}
      </div>
      <p className="muted small">Each step uses its own daily allowance. Your saved recipes are below.</p>
    </div>
  );
}

export function Tabs() {
  const tab = useStore((s) => s.tab);
  const running = useStore((s) => s.running);
  const tabs: { id: Tab; label: string }[] = [
    { id: "result", label: "Result" },
    { id: "activity", label: running ? "Activity •" : "Activity" },
    { id: "team", label: "Team" },
  ];
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          className={tab === t.id ? "active" : ""}
          data-tour={t.id === "team" ? "team-tab" : undefined}
          onClick={() => useStore.setState({ tab: t.id })}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function ResultPanel() {
  const results = useStore((s) => s.results);
  const currentId = useStore((s) => s.currentResultId);
  const [editing, setEditing] = useState(false);
  const r = results.find((x) => x.id === currentId) ?? results[0];

  if (!r) {
    return (
      <div className="empty">
        <p><b>No results yet.</b></p>
        <p className="muted">Give Jason a task above and watch the team get to work. The finished result shows up here.</p>
      </div>
    );
  }

  const copy = async (plain: boolean) => {
    await navigator.clipboard.writeText(plain ? markdownToPlainText(r.markdown) : r.markdown);
    actions.toast(plain ? "Copied as plain text." : "Copied as Markdown.");
  };
  const download = () => {
    const blob = new Blob([r.markdown], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slugify(r.title)}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const email = () => {
    let body = markdownToPlainText(r.markdown);
    if (body.length > 1800) body = `${body.slice(0, 1800)}…\n\n(Full version: see the attached or downloaded file.)`;
    window.location.href = `mailto:?subject=${encodeURIComponent(r.title)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div className="result">
      {results.length > 1 && (
        <label className="result-picker">
          <span className="sr-only">Choose a result</span>
          <select value={r.id} onChange={(e) => useStore.setState({ currentResultId: e.target.value })}>
            {results.map((x) => (
              <option key={x.id} value={x.id}>
                {new Date(x.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {x.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <ReviewBar r={r} editing={editing} onEdit={() => setEditing((v) => !v)} onSendBack={(why) => askForChanges(r, why)} />
      <div className="result-actions">
        <button type="button" className="btn small" onClick={() => void copy(false)}>Copy Markdown</button>
        <button type="button" className="btn small" onClick={() => void copy(true)}>Copy text</button>
        <button type="button" className="btn small" onClick={download}>Download .md</button>
        <button type="button" className="btn small" onClick={() => void downloadPdf(r)} title="A PDF with your logo and business name on top">PDF</button>
        <button type="button" className="btn small" onClick={() => void downloadWord(r)} title="An editable Word file with your logo and business name on top">Word</button>
        <button type="button" className="btn small" onClick={() => approval.gate(r, "email it", email)}>Email</button>
        <button type="button" className="btn small primary" onClick={() => approval.gate(r, "share a link", () => useShares.setState({ dialog: { resultId: r.id } }))}>
          Share link
        </button>
        <button type="button" className="btn small" onClick={() => approval.gate(r, "share a card", () => rewardsUi.cardKit(r))} title="A page of its own with a picture, to post on X or Telegram; you earn points when people open it">
          📣 Share card
        </button>
      </div>
      {r.savedPath && (
        <p className="saved-link small">
          📁 Saved in{" "}
          <button type="button" className="link-btn" onClick={() => filesUi.open(r.savedPath, /\.[a-z0-9]{2,5}$/i.test(r.savedPath!))}>
            {displayPath(r.savedPath)}
          </button>
        </p>
      )}
      {r.sharedBy && <p className="notice small">Shared by {r.sharedBy} in your shared office.</p>}
      <ResultExtras r={r} />
      {r.meeting && <MeetingActions r={{ ...r, meeting: r.meeting }} />}
      <DocExtras r={r} />
      <div className="result-actions">
        <button
          type="button"
          className="btn small"
          title="Keep talking about this result, on the chat page, with the person who made it"
          onClick={() => {
            const id = startThreadAbout(authorOf(r.extra?.kind, !!r.meeting), r.title, r.markdown);
            window.open(`/chat?c=${encodeURIComponent(id)}`, "_blank", "noopener");
          }}
        >
          Continue in chat
        </button>
        <TranslateResult r={r} />
        {r.meeting && (
          <button
            type="button"
            className="btn small"
            disabled={useStore.getState().running}
            onClick={() => void services.docs?.deck(`Create a short presentation from the minutes of “${r.title}”`, r.markdown)}
          >
            Turn into slides
          </button>
        )}
      </div>
      {r.mode !== "normal" && (
        <p className="notice small">
          {r.mode === "demo" ? "Demo output: sample content, not a real AI answer." : "Made with the free fallback model."}
        </p>
      )}
      {editing && (
        <>
          <label htmlFor="result-edit" className="sr-only">Edit result Markdown</label>
          <textarea
            id="result-edit"
            className="result-editor"
            value={r.markdown}
            onChange={(e) => {
              actions.updateResult(r.id, e.target.value);
              approval.edited(r);
            }}
          />
        </>
      )}
      <article className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(r.markdown) }} />
    </div>
  );
}

export function ActivityLog() {
  const log = useStore((s) => s.log);
  if (!log.length) return <div className="empty"><p className="muted">The office is quiet. Activity from the team shows up here.</p></div>;
  return (
    <ol className="activity">
      {log.map((l) => (
        <li key={l.id}>
          {l.who ? <Avatar id={l.who} size={22} /> : <span className="avatar-placeholder" />}
          <time>{new Date(l.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
          <span>{l.text}</span>
        </li>
      ))}
    </ol>
  );
}

export function TeamPanel({ scene }: { scene: OfficeScene | null }) {
  const statuses = useStore((s) => s.statuses);
  const pick = (id: EmployeeId) => {
    scene?.select(id);
    useStore.setState({ selected: id });
  };
  return (
    <ul className="team">
      {TEAM.map((e) => {
        const st = statuses[e.id];
        const label = st?.text ? st.text : e.id === "rosa" ? "At the front desk" : "Idle";
        return (
          <li key={e.id}>
            <button type="button" onClick={() => pick(e.id)}>
              <Avatar id={e.id} size={36} />
              <span className="who">
                <b>{e.name}</b>
                <span className="muted small">{e.role}</span>
              </span>
              <span className="state small">
                <StatusDot tone={st?.text ? st.tone : "idle"} />
                {label}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
