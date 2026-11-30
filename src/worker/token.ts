// Signed, short-lived task tokens: "<id>.<expiresAtSeconds>.<signature>"

const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(data));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomId(bytes = 16): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signToken(secret: string, id: string, expiresAt: number): Promise<string> {
  return `${id}.${expiresAt}.${await hmac(secret, `${id}.${expiresAt}`)}`;
}

/** Returns the session id when the signature is valid and not expired, otherwise null. */
export async function verifyToken(secret: string, token: string, nowSeconds = Date.now() / 1000): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!/^(?:[a-z]{2,10}-)?[0-9a-f]{32}$/.test(id) || !Number.isFinite(exp) || exp < nowSeconds) return null;
  const expected = await hmac(secret, `${id}.${exp}`);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? id : null;
}
