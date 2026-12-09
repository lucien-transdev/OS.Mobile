import {
  parsePhoneNumberWithError,
  isValidPhoneNumber,
  AsYouType,
  getExampleNumber,
  isSupportedCountry,
  validatePhoneNumberLength,
  CountryCode,
} from 'libphonenumber-js/max';
import examples from 'libphonenumber-js/examples.mobile.json';
import { Country } from './countries';
import { DEFAULT_STRINGS, fillPlaceholders } from './strings';

/**
 * Raison pour laquelle un numéro est refusé.
 * Le composant traduit ce code avec le .resx (voir strings.ts → ERROR_KEYS).
 */
export type PhoneErrorCode =
  | 'REQUIRED'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'INVALID'
  | 'NOT_A_NUMBER'
  | 'INVALID_COUNTRY';

export interface ValidationResult {
  isValid: boolean;
  formattedNational: string;
  formattedInternational: string;
  e164: string;
  /** null si le numéro est valide. */
  errorCode: PhoneErrorCode | null;
  /** Message en anglais (gardé pour les tests et le mode hors Dynamics). */
  errorMessage: string | null;
}

/** Message anglais correspondant à un code (textes de strings.ts). */
export const englishMessage = (code: PhoneErrorCode, countryLabel = ''): string => {
  switch (code) {
    case 'REQUIRED':        return DEFAULT_STRINGS.PhoneValidation_Required;
    case 'TOO_SHORT':       return DEFAULT_STRINGS.PhoneValidation_TooShort;
    case 'TOO_LONG':        return DEFAULT_STRINGS.PhoneValidation_TooLong;
    case 'NOT_A_NUMBER':    return DEFAULT_STRINGS.PhoneValidation_NotANumber;
    case 'INVALID_COUNTRY': return DEFAULT_STRINGS.PhoneValidation_InvalidCountry;
    case 'INVALID':
    default:
      return countryLabel
        ? fillPlaceholders(DEFAULT_STRINGS.PhoneValidation_Invalid, [countryLabel])
        : 'Invalid phone number';
  }
};

/**
 * Traduit une erreur de libphonenumber (message = 'TOO_SHORT', 'NOT_A_NUMBER'…)
 * ou un résultat de validatePhoneNumberLength en notre code d'erreur.
 */
export const toErrorCode = (reason: unknown): PhoneErrorCode => {
  const text = reason instanceof Error ? reason.message : String(reason ?? '');
  switch (text) {
    case 'TOO_SHORT':       return 'TOO_SHORT';
    case 'TOO_LONG':        return 'TOO_LONG';
    case 'NOT_A_NUMBER':    return 'NOT_A_NUMBER';
    case 'INVALID_COUNTRY': return 'INVALID_COUNTRY';
    default:                return 'INVALID';   // INVALID_LENGTH, erreur inconnue…
  }
};

const failure = (
  code: PhoneErrorCode,
  digits: string,
  fullNumber: string,
  countryLabel?: string
): ValidationResult => ({
  isValid: false,
  formattedNational: digits,
  formattedInternational: fullNumber,
  e164: fullNumber,
  errorCode: code,
  errorMessage: englishMessage(code, countryLabel),
});

export const validatePhone = (
  localNumber: string,
  dialCode: string,
  iso2: string,
  countryName?: string
): ValidationResult => {
  const digits = localNumber.replace(/\D/g, '');
  const label = countryName ?? iso2;

  if (!digits) {
    return { ...failure('REQUIRED', '', '', label), e164: '' };
  }

  const fullNumber = dialCode + digits;

  try {
    // validatePhoneNumberLength renvoie undefined si la longueur est bonne,
    // sinon TOO_SHORT, TOO_LONG, INVALID_LENGTH, NOT_A_NUMBER ou INVALID_COUNTRY.
    const lengthResult = validatePhoneNumberLength(fullNumber, iso2 as CountryCode);
    if (lengthResult && lengthResult !== 'INVALID_LENGTH') {
      return failure(toErrorCode(lengthResult), digits, fullNumber, label);
    }

    const isValid = isValidPhoneNumber(fullNumber, iso2 as CountryCode);
    const parsed = parsePhoneNumberWithError(fullNumber, iso2 as CountryCode);

    return {
      isValid,
      formattedNational: parsed?.formatNational() ?? digits,
      formattedInternational: parsed?.formatInternational() ?? fullNumber,
      e164: parsed?.format('E.164') ?? fullNumber,
      errorCode: isValid ? null : 'INVALID',
      errorMessage: isValid ? null : englishMessage('INVALID', label),
    };
  } catch (e) {
    return failure(toErrorCode(e), digits, fullNumber, label);
  }
};

export const getPlaceholderForCountry = (iso2: string, fallback = 'Enter phone number'): string => {
  try {
    if (!isSupportedCountry(iso2 as CountryCode)) return fallback;
    const example = getExampleNumber(iso2 as CountryCode, examples as never);
    return example?.formatNational() ?? fallback;
  } catch {
    return fallback;
  }
};

export const formatAsYouType = (input: string, iso2: string): string => {
  try {
    const digits = input.replace(/\D/g, '');
    const formatter = new AsYouType(iso2 as CountryCode);
    return formatter.input(digits);
  } catch {
    return input;
  }
};

/** Résultat de la relecture d'une valeur stockée en base. */
export interface InitialValue {
  /** Pays à afficher dans le sélecteur. */
  country: Country;
  /** Numéro national (chiffres) à droite de l'indicatif ; '' si vide ou illisible. */
  localNumber: string;
  /** Numéro complet E.164 reconstruit ; '' si vide ou illisible. */
  e164: string;
  /** Valeur telle qu'elle est en base (sans espaces autour). */
  rawValue: string;
  /** false si la base contient quelque chose qu'on n'a pas su découper. */
  isReadable: boolean;
  /** Raison, si la valeur est illisible. */
  errorCode: PhoneErrorCode | null;
}

/**
 * Relit la valeur stockée en base, quel que soit son format :
 *  - avec "+"  ("+33612345678")         → pays déduit de l'indicatif ;
 *  - sans "+"  ("06 12 34 56 78", "0033…") → lue avec le pays par défaut (1er de la liste, France) ;
 *  - illisible ("abc", indicatif inconnu…) → isReadable = false, on garde rawValue
 *    pour l'afficher telle quelle, avec la raison dans errorCode.
 * Une valeur non vide en base ne donne donc JAMAIS un champ vide.
 */
export const parseInitialValue = (value: string, countryList: Country[]): InitialValue => {
  const defaultCountry = countryList[0];
  const rawValue = (value ?? '').trim();

  if (!rawValue) {
    return { country: defaultCountry, localNumber: '', e164: '', rawValue: '', isReadable: true, errorCode: null };
  }

  const unreadable = (code: PhoneErrorCode): InitialValue => ({
    country: defaultCountry,
    localNumber: '',
    e164: '',
    rawValue,
    isReadable: false,
    errorCode: code,
  });

  try {
    const hasPlus = rawValue.startsWith('+');
    const parsed = parsePhoneNumberWithError(
      rawValue,
      hasPlus ? undefined : (defaultCountry.iso2 as CountryCode)
    );
    const dialCode = '+' + parsed.countryCallingCode;
    // 1) le pays exact trouvé par libphonenumber (ex. Canada pour +1 6…),
    // 2) sinon le 1er pays de la liste qui a cet indicatif (ex. USA pour +1).
    const match =
      countryList.find((c) => c.iso2 === parsed.country && c.dialCode === dialCode) ??
      countryList.find((c) => c.dialCode === dialCode);
    if (!match) return unreadable('INVALID_COUNTRY');

    return {
      country: match,
      // nationalNumber ne contient pas le 0 national (France) mais garde le 0
      // quand il fait partie du numéro (Italie).
      localNumber: String(parsed.nationalNumber),
      e164: parsed.number,
      rawValue,
      isReadable: true,
      errorCode: null,
    };
  } catch (e) {
    return unreadable(toErrorCode(e));
  }
};

/**
 * Valide la valeur chargée depuis la base (à l'ouverture de la fiche).
 * Ne fait qu'un calcul : n'envoie rien à Dynamics.
 */
export const validateInitialValue = (init: InitialValue): ValidationResult | null => {
  // Cas 1 : base vide
  if (!init.rawValue){
    return null;
  }
  // Cas 2 : valeur illisible
  if (!init.isReadable){
    const code = init.errorCode ?? 'INVALID';
    return {
      isValid: false,
      formattedNational: init.rawValue,
      formattedInternational: init.rawValue,
      e164: init.rawValue,
      errorCode: code,
      errorMessage: englishMessage(code, init.country.name),
    };
  }

  // Cas 3 : valeur lisible
  return validatePhone(init.localNumber, init.country.dialCode, init.country.iso2, init.country.name);
};

/**
 * Texte à afficher dans le champ (à droite de l'indicatif) pour la valeur chargée.
 * Ex. "+33686497704" → "6 86 49 77 04" ; "abc" → "abc" (gardé tel quel).
 */
export const displayInitialValue = (init: InitialValue): string => {
  // Cas 1 : base vide
  if (!init.rawValue){
    return "";
  }
  // Cas 2 : valeur illisible → on montre ce qu'il y a en base
  if (!init.isReadable){
    return init.rawValue;
  }
  // Cas 3 : valeur lisible → numéro mis en forme
  return formatForDisplay(init.e164, init.country.dialCode) || init.localNumber;
};

/**
 * Numéro à afficher à droite de l'indicatif, sans préfixe national.
 * Ex. "+33686497704" avec "+33" → "6 86 49 77 04".
 * La mise en forme vient de libphonenumber (format international, pays par pays).
 */
export const formatForDisplay = (e164: string, dialCode: string): string => {
  try {
    const parsed = parsePhoneNumberWithError(e164);
    if (!parsed) return '';
    const international = parsed.formatInternational(); // "+33 6 86 49 77 04"
    return international.startsWith(dialCode)
      ? international.slice(dialCode.length).trim()
      : String(parsed.nationalNumber);
  } catch {
    return '';
  }
};