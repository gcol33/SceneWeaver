import { THEMES } from '../../src/theme/themes.ts';
import type { AuditRequest } from './audit.ts';

export const THEME_IDS = THEMES.map((theme) => theme.id);

export const WINDOW_SIZES = [
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
] as const;

/** One animation frame at 60 Hz. */
export const FRAME_MS = 1000 / 60;

/** The audit request for `what`, at one step per frame, with one tolerance for all browsers. */
export function auditRequest(what: AuditRequest['what'], _browser: string): AuditRequest {
  return { what, frameMs: FRAME_MS, shapingTolerance: 0.25 };
}
