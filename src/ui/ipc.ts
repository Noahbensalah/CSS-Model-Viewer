import { ModelError } from '../core/errors.ts';
import type { FileProvider } from '../core/provider.ts';
import type { Bridge, MethodName, Methods } from '../main/api.ts';

declare global { interface Window { bridge: Bridge; } }

/** Appelle le processus principal et reconstitue les erreurs lisibles. */
export async function call<K extends MethodName>(method: K, ...args: Parameters<Methods[K]>): Promise<ReturnType<Methods[K]>> {
  const r = await window.bridge.invoke(method, ...args);
  if (r.ok) return r.value as ReturnType<Methods[K]>;
  throw new ModelError(r.error.title, r.error.message, r.error.hint);
}
export const provider: FileProvider = {
  read: (ref) => call('read', ref),
  sibling: (ref, name) => call('sibling', ref, name),
  resolve: (path, context) => call('resolve', path, context),
};
