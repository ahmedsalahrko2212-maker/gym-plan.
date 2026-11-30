import type { CoachApi, Result } from '../../shared/api';

declare global {
  interface Window { coach?: CoachApi }
}

export class ApiError extends Error {
  constructor(public code: string) { super(code); }
}

/** The typed bridge to the main process (exists only inside the desktop program). */
export function bridge(): CoachApi {
  if (!window.coach) throw new ApiError('no_bridge');
  return window.coach;
}

/** Unwrap a Result: return the data or throw ApiError(code). */
export async function call<T>(p: Promise<Result<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new ApiError(r.error);
  return r.data;
}
