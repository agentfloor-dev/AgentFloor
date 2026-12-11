export interface Env {
  DB: D1Database;
  /** the static files (the changelog feed, for the standup) */
  ASSETS?: Fetcher;

  // secrets (.dev.vars locally, `wrangler secret put` in production)
  OPENROUTER_API_KEY?: string;
  DEEPGRAM_API_KEY?: string;
  TOKEN_SECRET?: string;
  MODEL_STT_FALLBACK?: string;
  TAVILY_API_KEY?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  /** Workers AI binding (production); local dev uses the REST API with the token above. */
  AI?: Ai;
  MODEL_IMAGE_FAST?: string;
  MODEL_IMAGE_HIGH?: string;
  MODEL_IMAGE_FALLBACK?: string;
  TAVILY_MONTHLY_CAP?: string;
  /** Owner-only moderation endpoints (/api/admin/*). Unset = admin API disabled. */
  ADMIN_TOKEN?: string;
  /** Owner mode: no daily quotas, always the main models (header X-Owner-Token). */
  OWNER_TOKEN?: string;
  /** Local dev only (.dev.vars): treat every request as the owner. Never set in production. */
  OWNER_ALL?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** $AGFL: the official contract address (empty until launch) and its public links. */
  AGFL_ADDRESS?: string;
  AGFL_LAUNCHPAD_URL?: string;
  /** Robinhood Chain endpoints (defaults to the official RPC and Blockscout explorer). */
  RH_RPC_URL?: string;
  /** Alchemy key (secret): faster Robinhood Chain RPC with batches and token balances. */
  ALCHEMY_API_KEY?: string;
  /** Paparazzi News API (verified news from our partner), server-side only. */
  PAPARAZZI_API_KEY?: string;
  /** Octio (octio.xyz) data API for Onchain Desk, server-side only; public data only */
  OCTIO_API_KEY?: string;
  /** optional: paid Octio calls a day for the whole office (default 250) */
  OCTIO_CALLS_PER_DAY?: string;
  /** optional: a private Solana RPC (or a Helius key) for Onchain Desk */
  SOLANA_RPC_URL?: string;
  HELIUS_API_KEY?: string;
  ONCHAIN_GLOBAL_PER_DAY?: string;
  QUOTA_ONCHAIN?: string;
  AGENT_GLOBAL_PER_DAY?: string;
  /** Agent Studio level 2: web searches by agents a day (per network, and in total), and answers on agents' own pages a day */
  AGENT_SEARCH_PER_IP?: string;
  AGENT_SEARCH_PER_DAY?: string;
  AGENT_PAGE_GLOBAL_PER_DAY?: string;
  /** optional: our own bot posts contest entries, the standup and the Team Battle to the community group */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  /** Support Desk level 2: answers by every help desk bubble a day, in total */
  HELP_DESK_GLOBAL_PER_DAY?: string;
  QUOTA_AGENT?: string;
  GAME_GLOBAL_PER_DAY?: string;
  QUOTA_GAME?: string;
  SUPPORT_GLOBAL_PER_DAY?: string;
  QUOTA_SUPPORT?: string;
  FINANCE_GLOBAL_PER_DAY?: string;
  QUOTA_FINANCE?: string;
  PEOPLE_GLOBAL_PER_DAY?: string;
  QUOTA_PEOPLE?: string;
  LEGAL_GLOBAL_PER_DAY?: string;
  QUOTA_LEGAL?: string;
  PODCAST_GLOBAL_PER_DAY?: string;
  QUOTA_PODCAST?: string;
  EVENTS_GLOBAL_PER_DAY?: string;
  QUOTA_EVENTS?: string;
  DATADESK_GLOBAL_PER_DAY?: string;
  QUOTA_DATADESK?: string;
  /** the most audio Podcast Studio keeps, in MB (it lives in D1) */
  PODCAST_MAX_MB?: string;
  QUOTA_JOBS?: string;
  JOBS_PER_DAY?: string;
  RH_EXPLORER_URL?: string;
  /** Public Turnstile site key (wrangler var; .dev.vars uses Cloudflare's test key). */
  TURNSTILE_SITE_KEY?: string;

  // vars (wrangler.jsonc)
  MODEL_MANAGER: string;
  MODEL_STAFF: string;
  MODEL_FREE_FALLBACK: string;
  REASONING_EFFORT: string;
  DAILY_BUDGET_USD: string;
  /** Extra AI budget a day that only verified holders use once the public budget runs out (default 2). */
  HOLDER_RESERVE_USD?: string;
  /** Burn for more: $AGFL per pack (default 25000) and the extra tasks it gives (default 5). */
  BURN_PACK_AGFL?: string;
  BURN_PACK_TASKS?: string;
  QUOTA_TASKS: string;
  QUOTA_CHATS: string;
  QUOTA_MEETINGS: string;
  QUOTA_IMAGES: string;
  QUOTA_SHARES?: string;
  QUOTA_SITES?: string;
  QUOTA_APPS?: string;
  QUOTA_PUBLISH?: string;
  QUOTA_LAUNCH?: string;
  QUOTA_COMMERCE?: string;
  QUOTA_RECIPES?: string;
  QUOTA_CREATIVE?: string;
  /** Email sign-in links (Resend). Without it, sign-in is by wallet only. */
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  SCHEDULE_GLOBAL_PER_DAY?: string;
  SCHEDULER?: DurableObjectNamespace;
  /** runs one /v1 team task in an alarm (a request can't wait a minute) */
  TASK_RUNNER?: DurableObjectNamespace;
  LAUNCH_GLOBAL_PER_DAY?: string;
  COMMERCE_GLOBAL_PER_DAY?: string;
  CREATIVE_GLOBAL_PER_DAY?: string;
  PUBLISH_GLOBAL_PER_DAY?: string;
  HIRE_APPS_PER_DAY?: string;
  /** Where published pages are served (a different origin from the app). Dev: http://pages.localhost:<port>. */
  PAGES_ORIGIN?: string;
  /** App Studio builds for the whole office per day (each one costs a little). */
  APP_GLOBAL_PER_DAY?: string;
  PRESENCE: DurableObjectNamespace<import("./presence").Presence>;
  QUOTA_VOICE?: string;
  /** whole $AGFL tokens for the Holder and Supporter tiers */
  HOLDER_MIN?: string;
  SUPPORTER_MIN?: string;
  /** hours tokens must be held before they count (default 24) */
  HOLDER_HOLD_HOURS?: string;
  QUOTA_PLANS?: string;
  /** public Privy app id: the wallet picker for holder verification */
  PRIVY_APP_ID?: string;
  /** Google OAuth client id (web) for Send to Google Drive; public, no secret needed. */
  GOOGLE_CLIENT_ID?: string;
  QUOTA_TTS?: string;
  QUOTA_VOICEOVER?: string;
  IP_QUOTA_MULTIPLIER: string;
  TASK_MAX_STEPS: string;
  TASK_TTL_SECONDS: string;
  MOCK_AI: string;
}

export function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
