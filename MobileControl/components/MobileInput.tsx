import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { countries, Country } from '../utils/countries';
import {
  validatePhone,
  parseInitialValue,
  validateInitialValue,
  displayInitialValue,
  ValidationResult,
  formatForDisplay,
} from '../utils/validation';
import { englishTranslator, ERROR_KEYS, makeCountryNamer } from '../utils/strings';
import type { Translate } from '../utils/strings';

// Debounce helper — returns a cancel function
function debounce<T extends (...args: Parameters<T>) => void>(fn: T, ms: number) {
  let id: ReturnType<typeof setTimeout>;
  const debounced = (...args: Parameters<T>) => { clearTimeout(id); id = setTimeout(() => fn(...args), ms); };
  debounced.cancel = () => clearTimeout(id);
  return debounced;
}
import './MobileInput.css';

const CountryFlag: React.FC<{ iso2: string; name: string; className?: string }> = ({ iso2, name, className }) => (
  <img
    src={`https://flagcdn.com/w40/${iso2.toLowerCase()}.png`}
    srcSet={`https://flagcdn.com/w80/${iso2.toLowerCase()}.png 2x`}
    width={22}
    height={16}
    alt={name}
    className={className}
    onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
      e.currentTarget.style.visibility = 'hidden';
    }}
  />
);

export interface MobileInputProps {
  initialValue: string;
  disabled: boolean;
  onChange: (e164Value: string) => void;
  onValidationChange?: (isValid: boolean, errorMessage: string | null) => void;
  /** Fonction de traduction (textes des .resx). */
  t?: Translate;
  /** Langue de l'utilisateur, ex. "fr" (pour les noms de pays). */
  locale?: string;
}

const MobileInput: React.FC<MobileInputProps> = ({
  initialValue,
  disabled,
  onChange,
  onValidationChange,
  t = englishTranslator,
  locale = 'en',
}) => {
  const parsedInit = React.useMemo(() => parseInitialValue(initialValue, countries), []);
  const initialResult = React.useMemo(() => validateInitialValue(parsedInit), [])
  
  // Noms des pays dans la langue de l'utilisateur (ex. "Allemagne" en français).
  const countryNamer = React.useMemo(() => makeCountryNamer(locale), [locale]);
  const nameOf = (c: Country): string => countryNamer(c.iso2, c.name);

  const [selectedCountry, setSelectedCountry]   = React.useState<Country>(parsedInit.country);
  const [localNumber, setLocalNumber]           = React.useState<string>(displayInitialValue(parsedInit));
  const [isTouched, setIsTouched]               = React.useState<boolean>(initialResult?.isValid === false);
  const [validationResult, setValidationResult] = React.useState<ValidationResult | null>(initialResult);
  const [isDropdownOpen, setIsDropdownOpen]     = React.useState<boolean>(false);
  const [searchQuery, setSearchQuery]           = React.useState<string>('');
  const [panelStyle, setPanelStyle]             = React.useState<React.CSSProperties>({});

  const triggerRef        = React.useRef<HTMLButtonElement>(null);
  const panelRef          = React.useRef<HTMLDivElement>(null);
  const searchRef         = React.useRef<HTMLInputElement>(null);
  const selectedItemRef   = React.useRef<HTMLLIElement>(null);
  const lastExternalValue = React.useRef<string>(initialValue);
  const valueBeforeFocus  = React.useRef<string>('');   // affichage au moment du clic dans le champ

  // Debounced validator — only runs 350ms after the user pauses typing.
  // Defined as a stable ref so it isn't recreated on every render.
  const debouncedValidate = React.useRef(
    debounce((raw: string, dialCode: string, iso2: string, countryName: string,
              setResult: (r: ValidationResult | null) => void,
              notify: (v: boolean, m: string | null) => void) => {
      if (!raw) { setResult(null); notify(false, null); return; }
      const result = validatePhone(raw, dialCode, iso2, countryName);
      setResult(result);
      notify(result.isValid, result.errorMessage);
    }, 350)
  ).current;

  // ── Nouvelle valeur envoyée par Dynamics (rafraîchissement, script…) ──────
  // Même traitement qu'à l'ouverture : on relit, on affiche, on valide.
  // Aucun emit : la fiche ne doit pas devenir « modifiée ».
  React.useEffect(() => {
    // ① Écho de notre propre emit → rien à faire
    if (initialValue === lastExternalValue.current) return;
    lastExternalValue.current = initialValue;

    // ② Relire la valeur, puis calculer la validation
    const init = parseInitialValue(initialValue, countries);
    const result = validateInitialValue(init);

    // ③ Mettre à jour les 4 states
    setSelectedCountry(init.country);
    setLocalNumber(displayInitialValue(init));
    setValidationResult(result);
    setIsTouched(result?.isValid === false);
  }, [initialValue]);

  // ── Portal position ───────────────────────────────────────────────────────
  const computePanelStyle = React.useCallback(() => {
    if (!triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    setPanelStyle({ position: 'fixed', top: r.bottom + 4, left: r.left, width: 280, zIndex: 99999 });
  }, []);

  React.useEffect(() => {
    if (!isDropdownOpen) return;
    computePanelStyle();
    window.addEventListener('scroll', computePanelStyle, true);
    window.addEventListener('resize', computePanelStyle);
    return () => {
      window.removeEventListener('scroll', computePanelStyle, true);
      window.removeEventListener('resize', computePanelStyle);
    };
  }, [isDropdownOpen, computePanelStyle]);

  // ── Outside-click ─────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (!isDropdownOpen) return;
    const handler = (e: MouseEvent) => {
      const inTrigger = triggerRef.current?.contains(e.target as Node);
      const inPanel   = panelRef.current?.contains(e.target as Node);
      if (!inTrigger && !inPanel) {
        setIsDropdownOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isDropdownOpen]);

  // Cancel pending debounced validation on unmount
  React.useEffect(() => () => debouncedValidate.cancel(), []);

  // ── Auto-scroll + focus search on open ───────────────────────────────────
  React.useEffect(() => {
    if (!isDropdownOpen) return;
    const raf = requestAnimationFrame(() => {
      selectedItemRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
      searchRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [isDropdownOpen]);

  const filteredCountries: Country[] = React.useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        nameOf(c).toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q)
    );
  }, [searchQuery, countryNamer]);

  const containerClass = React.useMemo(() => {
    const cls = ['mobile-input-container'];
    if (disabled) {
      cls.push('is-disabled');
    } else if (isTouched && validationResult) {
      cls.push(validationResult.isValid ? 'is-valid' : 'is-invalid');
    }
    return cls.join(' ');
  }, [disabled, isTouched, validationResult]);

  const handleToggleDropdown = React.useCallback(() => {
    if (disabled) return;
    setIsDropdownOpen((prev) => {
      if (prev) setSearchQuery('');
      return !prev;
    });
  }, [disabled]);

  // Envoie une valeur à Dynamics en notant qu'elle vient de nous,
  // pour ignorer l'« écho » que Dynamics renvoie ensuite via updateView.
  const emit = (value: string) => {
    lastExternalValue.current = value;
    onChange(value);
  };

  const handleCountrySelect = (country: Country) => {
    setSelectedCountry(country);
    setIsDropdownOpen(false);
    setSearchQuery('');
    debouncedValidate.cancel();

    const raw = localNumber.replace(/\D/g, '');
    if (raw) {
      setIsTouched(true);
      const result = validatePhone(raw, country.dialCode, country.iso2, country.name);
      setValidationResult(result);
      onValidationChange?.(result.isValid, result.errorMessage);

      // On n'envoie que si la valeur a vraiment changé
      const newValue = result.e164 || country.dialCode + raw;
      if (newValue !== lastExternalValue.current) {
        emit(newValue);
      }
    }
  };

  // ── FAST path: on every keystroke ─────────────────────────────────────────
  // We store raw digits immediately (instant re-render) and send the E.164
  // computed by libphonenumber-js (it decides whether a leading 0 is dropped,
  // e.g. France, or kept, e.g. Italy). Display formatting runs only on blur;
  // the error message is debounced so it doesn't compete with rapid input.
  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    setLocalNumber(raw);                                    // raw digits, no formatting
    emit(raw
      ? validatePhone(raw, selectedCountry.dialCode, selectedCountry.iso2, selectedCountry.name).e164
      : '');

    if (isTouched) {
      // Debounce: wait for pause in typing before running libphonenumber-js
      debouncedValidate(
        raw,
        selectedCountry.dialCode,
        selectedCountry.iso2,
        selectedCountry.name,
        setValidationResult,
        (v, m) => onValidationChange?.(v, m)
      );
    }
  };

  // ── Clic dans le champ : on note l'affichage, puis on retire les espaces ─
  // (on ne retire QUE les espaces : "abc" doit rester "abc")
  const handleFocus = () => {
    valueBeforeFocus.current = localNumber;
    const sansEspaces = localNumber.replace(/\s/g, '');
    if (sansEspaces !== localNumber) setLocalNumber(sansEspaces);
  };

  // ── Sortie du champ : mise en forme + validation complète ─────────────────
  const handleBlur = () => {
    debouncedValidate.cancel();
    // Rien n'a changé depuis le clic → on remet l'affichage d'avant, sans rien envoyer
    if (localNumber === valueBeforeFocus.current.replace(/\s/g, '')) {
      setLocalNumber(valueBeforeFocus.current);
      return;
    }
    setIsTouched(true);
    const raw = localNumber.replace(/\D/g, '');
    if (!raw) {
      setLocalNumber('');
      setValidationResult(null);
      onValidationChange?.(false, null);
      return;
    }
    const result = validatePhone(raw, selectedCountry.dialCode, selectedCountry.iso2, selectedCountry.name);
    // Numéro valide : affichage propre, sans préfixe national (ex. "6 86 49 77 04").
    // Invalide : on laisse ce que l'utilisateur a tapé, pour qu'il puisse corriger.
    setLocalNumber(result.isValid ? formatForDisplay(result.e164, selectedCountry.dialCode) : raw);
    setValidationResult(result);
    onValidationChange?.(result.isValid, result.errorMessage);
    // Pas d'emit ici : handleNumberChange a déjà envoyé la valeur à chaque touche.
  };

  const dropdownPanel = isDropdownOpen
    ? ReactDOM.createPortal(
        <div ref={panelRef} className="country-dropdown" style={panelStyle} role="dialog">
          <input
            ref={searchRef}
            type="text"
            className="country-search"
            placeholder={t('PhoneInput_SearchCountry')}
            value={searchQuery}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(e.target.value)}
            onMouseDown={(e: React.MouseEvent) => e.stopPropagation()}
          />
          <ul className="country-list" role="listbox">
            {filteredCountries.length === 0 ? (
              <li className="country-list-empty">{t('PhoneInput_NoResults')}</li>
            ) : (
              filteredCountries.map((country: Country) => {
                const isSelected = country.iso2 === selectedCountry.iso2;
                return (
                  <li
                    key={country.iso2}
                    ref={isSelected ? selectedItemRef : undefined}
                    role="option"
                    aria-selected={isSelected}
                    className={`country-list-item${isSelected ? ' selected' : ''}`}
                    onMouseDown={(e: React.MouseEvent) => {
                      e.preventDefault();
                      handleCountrySelect(country);
                    }}
                  >
                    <CountryFlag iso2={country.iso2} name={nameOf(country)} className="country-flag" />
                    <span className="country-dial-code">{country.dialCode}</span>
                    <span className="country-name">{nameOf(country)}</span>
                  </li>
                );
              })
            )}
          </ul>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="mobile-input-wrapper">
      <div className={containerClass}>

        <div className="country-selector">
          <button
            ref={triggerRef}
            type="button"
            className="country-selector-button"
            disabled={disabled}
            onClick={handleToggleDropdown}
            aria-haspopup="listbox"
            aria-expanded={isDropdownOpen}
          >
            <CountryFlag iso2={selectedCountry.iso2} name={nameOf(selectedCountry)} className="country-flag" />
            <span className="country-dial">{selectedCountry.dialCode}</span>
            <span className="dropdown-arrow">▾</span>
          </button>
        </div>

        <input
          type="tel"
          className="phone-number-input"
          value={localNumber}
          placeholder={disabled ? '' : t('PhoneInput_Placeholder')}
          disabled={disabled}
          onChange={handleNumberChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          inputMode="tel"
        />
      </div>

      {dropdownPanel}

      {isTouched && validationResult && !validationResult.isValid && validationResult.errorCode && (
        <div className="phone-error-message" role="alert">
          ⚠ {t(ERROR_KEYS[validationResult.errorCode], nameOf(selectedCountry))}
        </div>
      )}
    </div>
  );
};

export default MobileInput;