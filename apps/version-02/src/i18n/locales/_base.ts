import type { Messages } from '../types';

export function makeMessages(base: Messages, overrides: Messages): Messages {
  return { ...base, ...overrides };
}
