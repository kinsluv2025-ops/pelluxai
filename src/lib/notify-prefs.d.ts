export declare const EMAIL_PREF_BY_KIND: Record<string, string>;
export declare const EMAIL_DEFAULTS: Record<string, boolean>;
export declare function shouldEmail(kind: string, prefs: Record<string, unknown> | null | undefined): boolean;
export declare const LOW_CREDIT_THRESHOLD: number;
export declare function crossedLowCredit(before: number, after: number): boolean;
