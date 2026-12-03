// A signature on every picture Pablo paints, so a poster entered in the contest is known to be one the
// office made (and passed the image safety check), not any picture someone uploads.
import type { Env } from "./env";
import { secret } from "./http";
import { sha256Hex } from "./token";

export const signPoster = (env: Env, dataUrl: string) => sha256Hex(`${secret(env)}:poster:${dataUrl}`);

export async function posterSigOk(env: Env, dataUrl: string, sig: string): Promise<boolean> {
  const want = await signPoster(env, dataUrl);
  if (want.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
