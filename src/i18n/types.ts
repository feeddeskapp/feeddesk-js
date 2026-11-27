export type Messages = Record<string, string>;

export interface LocaleLoader {
  (code: string): Promise<Messages | null>;
}
