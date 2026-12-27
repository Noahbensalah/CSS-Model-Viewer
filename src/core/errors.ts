/** Erreur destinée à l'utilisateur : un titre simple, une explication et une piste de solution. */
export class ModelError extends Error {
  constructor(
    readonly title: string,
    message: string,
    readonly hint = '',
  ) {
    super(message);
    this.name = 'ModelError';
  }
}

export type Severity = 'erreur' | 'avertissement' | 'info';

/** Problème non bloquant rencontré pendant le chargement. */
export interface Diagnostic {
  severity: Severity;
  title: string;
  detail: string;
}
