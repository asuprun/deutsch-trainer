import 'server-only';
import { getSupabaseAdmin } from '@/lib/supabase/server';

// Begrenzung der Login-Versuche (Tabelle login_attempts, siehe supabase/login_attempts.sql)
export const WINDOW_MIN = 15;
export const MAX_PER_IP = 5; // Fehlversuche je IP im Fenster
export const MAX_GLOBAL = 50; // alle IPs zusammen - bremst verteiltes Raten

/** Client-IP: auf Vercel setzt die Plattform x-forwarded-for selbst (nicht vom Client fälschbar). */
export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  return (xff?.split(',')[0] || req.headers.get('x-real-ip') || 'unbekannt').trim();
}

/** true = gesperrt. Bei DB-Fehler offen (kein Aussperren des Besitzers), aber protokolliert. */
export async function isBlocked(ip: string): Promise<boolean> {
  const seit = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
  const db = getSupabaseAdmin();
  const [proIp, gesamt] = await Promise.all([
    db.from('login_attempts').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('created_at', seit),
    db.from('login_attempts').select('id', { count: 'exact', head: true }).gte('created_at', seit),
  ]);
  if (proIp.error || gesamt.error) {
    console.error('login rate-limit: DB-Fehler', proIp.error ?? gesamt.error);
    return false;
  }
  return (proIp.count ?? 0) >= MAX_PER_IP || (gesamt.count ?? 0) >= MAX_GLOBAL;
}

export async function recordFailure(ip: string): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from('login_attempts').insert({ ip });
  if (error) console.error('login rate-limit: insert', error);
  // Aufräumen: alles älter als ein Tag
  await db.from('login_attempts').delete().lt('created_at', new Date(Date.now() - 86_400_000).toISOString());
}

export async function clearFailures(ip: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from('login_attempts').delete().eq('ip', ip);
  if (error) console.error('login rate-limit: clear', error);
}
