// אימות שבקשה מגיעה באמת מ-GitHub Actions של הריפו שלנו (OIDC), בלי סוד משותף: GitHub חותם JWT
// לכל ריצה, ואנחנו בודקים את החתימה מול המפתחות הציבוריים של GitHub ואת הריפו/הענף שבתוכו.
// משמש את תהליך העלאת הקלטות הלייבים לספריית השיעורים (.github/workflows/lesson-upload.yml)
// ואת בקר האיכות (.github/workflows/site-audit.yml) - כל קריאה מאשרת רק את קובץ ה-workflow שלה
import { createPublicKey, verify, type JsonWebKey } from 'crypto';

const ISSUER = 'https://token.actions.githubusercontent.com';
const JWKS_URL = `${ISSUER}/.well-known/jwks`;
export const OIDC_AUDIENCE = 'shirandimor.com';
const REPO = 'ShiranDimor/shirandimor';

let cache: { at: number; keys: (JsonWebKey & { kid?: string })[] } | null = null;
async function jwks() {
  if (cache && Date.now() - cache.at < 60 * 60 * 1000) return cache.keys;
  const res = await fetch(JWKS_URL, { cache: 'no-store' });
  const data = await res.json();
  cache = { at: Date.now(), keys: data.keys || [] };
  return cache.keys;
}

const b64 = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export async function verifyGithubOidc(request: Request, workflowFile = 'lesson-upload.yml'): Promise<{ ok: true; ref: string; workflow: string } | { ok: false; reason: string }> {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'no_token' };
  let header: { alg?: string; kid?: string }, claims: Record<string, unknown>;
  try {
    header = JSON.parse(b64(parts[0]).toString());
    claims = JSON.parse(b64(parts[1]).toString());
  } catch {
    return { ok: false, reason: 'bad_token' };
  }
  if (header.alg !== 'RS256') return { ok: false, reason: 'alg' };
  const key = (await jwks()).find((k) => k.kid === header.kid);
  if (!key) return { ok: false, reason: 'kid' };
  const good = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key, format: 'jwk' }), b64(parts[2]));
  if (!good) return { ok: false, reason: 'signature' };
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== ISSUER) return { ok: false, reason: 'iss' };
  if (claims.aud !== OIDC_AUDIENCE) return { ok: false, reason: 'aud' };
  if (typeof claims.exp !== 'number' || claims.exp < now) return { ok: false, reason: 'exp' };
  if (claims.repository !== REPO) return { ok: false, reason: 'repo' };
  const workflow = String(claims.workflow_ref || '');
  if (!workflow.startsWith(`${REPO}/.github/workflows/${workflowFile}@`)) return { ok: false, reason: 'workflow' };
  return { ok: true, ref: String(claims.ref || ''), workflow };
}
