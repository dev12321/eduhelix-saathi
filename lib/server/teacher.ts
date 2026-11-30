// Teacher access for changing the simulation library. When TEACHER_PIN is set
// (the public site sets it), every change needs that PIN in the
// x-saathi-teacher-pin header; when it is not set (a local demo), changes are open.
import crypto from 'node:crypto';
import { envValue } from '@/lib/plugins/config';
import { json } from './run-plugin';

const teacherPin = (env: Record<string, string | undefined>) => envValue(env, 'TEACHER_PIN'); // a .env.example placeholder counts as unset

export const pinRequired = (env = process.env): boolean => Boolean(teacherPin(env));

export function pinOk(req: Request, env = process.env): boolean {
  const want = teacherPin(env);
  if (!want) return true;
  const got = req.headers.get('x-saathi-teacher-pin')?.trim() || '';
  const a = crypto.createHash('sha256').update(got).digest();
  const b = crypto.createHash('sha256').update(want).digest();
  return crypto.timingSafeEqual(a, b);
}

/** A 401 response when the PIN is needed and missing or wrong, else null. */
export const needPin = (req: Request): Response | null => (pinOk(req) ? null : json({ error: 'pin-required' }, 401));
