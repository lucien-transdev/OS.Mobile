/**
 * Textes du composant et traduction.
 *
 * Les textes affichés viennent des fichiers strings/MobileControl.<LCID>.resx
 * (lus par Dynamics avec context.resources.getString).
 * DEFAULT_STRINGS sert de secours en anglais : si une clé manque dans le .resx
 * de la langue de l'utilisateur, on affiche ce texte au lieu de la clé brute.
 *
 * ⚠️ Toute clé ajoutée ici doit être ajoutée dans CHAQUE fichier .resx
 *    (le test tests/resx.test.ts le vérifie).
 */
import type { PhoneErrorCode } from './validation';

export const DEFAULT_STRINGS = {
  PhoneValidation_Required: 'Phone number is required',
  PhoneValidation_TooShort: 'Phone number is too short',
  PhoneValidation_TooLong: 'Phone number is too long',
  PhoneValidation_Invalid: 'Invalid {0} phone number',
  PhoneValidation_NotANumber: 'This is not a valid phone number',
  PhoneValidation_InvalidCountry: 'Unknown country calling code',
  PhoneInput_Placeholder: 'Enter phone number',
  PhoneInput_SearchCountry: 'Search country...',
  PhoneInput_NoResults: 'No results',
};

export type StringKey = keyof typeof DEFAULT_STRINGS;

/** Fonction de traduction : t('PhoneValidation_Invalid', 'France'). */
export type Translate = (key: StringKey, ...args: string[]) => string;

/** Code d'erreur de validatePhone → clé du .resx. */
export const ERROR_KEYS: Record<PhoneErrorCode, StringKey> = {
  REQUIRED: 'PhoneValidation_Required',
  TOO_SHORT: 'PhoneValidation_TooShort',
  TOO_LONG: 'PhoneValidation_TooLong',
  INVALID: 'PhoneValidation_Invalid',
  NOT_A_NUMBER: 'PhoneValidation_NotANumber',
  INVALID_COUNTRY: 'PhoneValidation_InvalidCountry',
};

/** Remplace {0}, {1}… par les arguments. */
export const fillPlaceholders = (text: string, args: string[]): string =>
  text.replace(/\{(\d+)\}/g, (match, i: string) => args[Number(i)] ?? match);

/**
 * Fabrique la fonction de traduction à partir de context.resources.getString.
 * Si la clé est absente du .resx, Dynamics renvoie la clé elle-même (ou rien) :
 * on prend alors le texte anglais par défaut.
 */
export const makeTranslator = (getString?: (key: string) => string | undefined | null): Translate =>
  (key, ...args) => {
    let text: string | undefined | null;
    try {
      text = getString?.(key);
    } catch {
      text = undefined;
    }
    if (!text || text === key) text = DEFAULT_STRINGS[key];
    return fillPlaceholders(text, args);
  };

/** Traducteur anglais, utilisé hors Dynamics (tests, npm start). */
export const englishTranslator: Translate = makeTranslator();

/** LCID Dynamics (context.userSettings.languageId) → code de langue du navigateur. */
const LCID_TO_LOCALE: Record<number, string> = {
  1033: 'en',
  1036: 'fr',
  1043: 'nl',
  1053: 'sv',
  2070: 'pt-PT',
  1046: 'pt-BR',
  1031: 'de',
  3082: 'es',
};

export const lcidToLocale = (lcid: number | undefined): string =>
  (lcid !== undefined && LCID_TO_LOCALE[lcid]) || 'en';

interface DisplayNamesLike { of(code: string): string | undefined }
type DisplayNamesCtor = new (locales: string[], options: { type: 'region' }) => DisplayNamesLike;

/**
 * Noms des pays dans la langue de l'utilisateur (Intl.DisplayNames).
 * Renvoie une fonction iso2 → nom ; si le navigateur ne sait pas traduire,
 * on garde le nom anglais de countries.ts.
 */
export const makeCountryNamer = (locale: string): ((iso2: string, fallback: string) => string) => {
  let names: DisplayNamesLike | null = null;
  try {
    const Ctor = (Intl as unknown as { DisplayNames?: DisplayNamesCtor }).DisplayNames;
    if (Ctor) names = new Ctor([locale, 'en'], { type: 'region' });
  } catch {
    names = null;
  }
  return (iso2, fallback) => {
    try {
      const name = names?.of(iso2);
      return name && name !== iso2 ? name : fallback;
    } catch {
      return fallback;
    }
  };
};