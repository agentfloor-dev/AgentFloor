// Websites built by Ravi: request shapes, the design plan, and the HTML safety pass that runs in
// both the worker and the browser ("Omar checks the code").
import { z } from "zod";
import { visitorIdSchema } from "./api";

export const SITE_LIMITS = {
  maxHtml: 150_000,
  revisions: 3,
  /** Steps in one website session: plan + build + revisions + spare. */
  steps: 8,
  ttlSeconds: 3 * 3600,
} as const;

/** Where the hero photo lives inside the site (replaced by a data URL in previews). */
export const HERO_SRC = "assets/hero.jpg";

export const siteStartSchema = z.object({ visitorId: visitorIdSchema, task: z.string().trim().min(3).max(4000) });
export const sitePlanReqSchema = z.object({ token: z.string().min(10).max(300), task: z.string().trim().min(3).max(4000), context: z.string().max(8000).optional() });
export const siteBuildReqSchema = z.object({
  token: z.string().min(10).max(300),
  task: z.string().trim().min(3).max(4000),
  plan: z.string().min(2).max(16000),
  hasImage: z.boolean().default(false),
});
export const siteReviseReqSchema = z.object({
  token: z.string().min(10).max(300),
  html: z.string().min(20).max(SITE_LIMITS.maxHtml),
  change: z.string().trim().min(3).max(1000),
  hasImage: z.boolean().default(false),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const sitePlanSchema = z.object({
  refused: z.boolean().optional(),
  reason: z.string().max(400).optional(),
  title: z.string().max(120).default("Website"),
  lang: z.string().max(12).default("en"),
  summary: z.string().max(400).default(""),
  style: z.string().max(200).default("clean, modern"),
  palette: z
    .object({ background: hex, surface: hex, text: hex, muted: hex, primary: hex, accent: hex })
    .partial()
    .default({}),
  fonts: z.object({ heading: z.string().max(40), body: z.string().max(40) }).partial().default({}),
  sections: z
    .array(
      z.object({
        type: z.string().max(30),
        heading: z.string().max(160).default(""),
        body: z.string().max(1200).default(""),
        items: z.array(z.object({ title: z.string().max(120).default(""), text: z.string().max(400).default("") })).max(12).optional(),
      }),
    )
    .max(14)
    .default([]),
  imagePrompt: z.string().max(600).optional(),
});
export type SitePlan = z.infer<typeof sitePlanSchema>;

export interface SiteStartRes {
  token: string;
  quota: import("./api").QuotaInfo;
}

/** Pull the HTML document out of a model reply (with or without ``` fences). */
export function extractHtml(text: string): string | null {
  const fenced = /```(?:html)?\s*([\s\S]*?)```/i.exec(text);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.search(/<!doctype html|<html[\s>]/i);
  if (start < 0) return null;
  const end = body.toLowerCase().lastIndexOf("</html>");
  return end > start ? body.slice(start, end + 7) : `${body.slice(start)}\n</html>`;
}

/**
 * Safety and hygiene pass on generated HTML: no external scripts, frames, embeds, redirects or
 * <base>; stylesheets only from Google Fonts; forms never post anywhere; no password fields.
 */
export function cleanSiteHtml(html: string): { html: string; fixes: string[] } {
  const fixes: string[] = [];
  const note = (msg: string) => !fixes.includes(msg) && fixes.push(msg);
  let out = html.slice(0, SITE_LIMITS.maxHtml);
  out = out.replace(/<script\b[^>]*\bsrc\s*=[^>]*>\s*<\/script>/gi, () => (note("Removed an external script"), ""));
  out = out.replace(/<(iframe|object|embed|frame|frameset|applet)\b[\s\S]*?(<\/\1>|\/?>)/gi, () => (note("Removed an embedded frame"), ""));
  out = out.replace(/<base\b[^>]*>/gi, () => (note("Removed a <base> tag"), ""));
  out = out.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh[^>]*>/gi, () => (note("Removed an automatic redirect"), ""));
  out = out.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?(stylesheet|preconnect)/i.test(tag)) return /rel\s*=\s*["']?icon/i.test(tag) ? tag : "";
    if (/href\s*=\s*["']https:\/\/fonts\.(googleapis|gstatic)\.com(\/|["'])/i.test(tag)) return tag;
    note("Removed an external stylesheet");
    return "";
  });
  out = out.replace(/<form\b([^>]*)>/gi, (_t, attrs: string) => {
    const a = attrs.replace(/\s(action|target)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    if (a !== attrs) note("Forms now stay on the page");
    return `<form${a} action="#">`;
  });
  out = out.replace(/(<input\b[^>]*\btype\s*=\s*["']?)password/gi, (_m, pre: string) => (note("Password fields turned into text fields"), `${pre}text`));
  out = out.replace(/\b(href|src|action)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, (_m, attr: string) => (note("Removed a javascript: link"), `${attr}="#"`));
  if (!/<meta[^>]+name\s*=\s*["']viewport/i.test(out)) {
    out = out.replace(/<head(\s[^>]*)?>/i, (h) => `${h}\n<meta name="viewport" content="width=device-width, initial-scale=1">`);
    note("Added a mobile viewport");
  }
  return { html: out, fixes };
}

/** Preview copy: hero image inlined and a strict CSP so the page can't reach anything else. */
export function previewHtml(html: string, heroDataUrl?: string): string {
  const csp =
    "default-src 'none'; img-src data: blob:; media-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; script-src 'unsafe-inline'; form-action 'none'";
  let out = heroDataUrl ? html.split(HERO_SRC).join(heroDataUrl) : html;
  // the sandbox has no storage and no history URLs of its own: give pages an in-memory
  // localStorage/sessionStorage, and let pushState/replaceState fall back to the #hash
  const shim =
    "<script>(function(){function mem(){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}}['localStorage','sessionStorage'].forEach(function(n){try{window[n].getItem('_')}catch(e){Object.defineProperty(window,n,{value:mem(),configurable:true})}});['pushState','replaceState'].forEach(function(f){var o=history[f].bind(history);history[f]=function(st,t,u){try{return o(st,t,u)}catch(e){var i=typeof u==='string'?u.indexOf('#'):-1;if(i>=0&&location.hash!==u.slice(i))location.hash=u.slice(i)}}})})();</script>";
  // in a srcdoc frame, "#section" resolves against the page around it and would load that page in the
  // frame: a link to a part of this page stays in this page (after the page's own click handlers ran)
  const hashLinks =
    "<script>addEventListener('click',function(e){if(e.defaultPrevented||e.button)return;var a=e.target&&e.target.closest&&e.target.closest('a[href^=\"#\"]');if(!a||(a.target&&a.target!=='_self'))return;e.preventDefault();var h=a.getAttribute('href');if(h==='#'){scrollTo(0,0);return}if(location.hash!==h)location.hash=h;else{try{dispatchEvent(new HashChangeEvent('hashchange'))}catch(x){}}});</script>";
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}">${shim}${hashLinks}`;
  out = /<head(\s[^>]*)?>/i.test(out) ? out.replace(/<head(\s[^>]*)?>/i, (h) => `${h}\n${meta}`) : `${meta}\n${out}`;
  return out;
}
