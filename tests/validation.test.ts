/**
 * Tests unitaires de MobileControl/utils/validation.ts
 *
 * Lancer : npm test
 *
 * Principe : on ne fabrique pas de numéros à la main. Pour chaque pays de
 * countries.ts, on utilise le numéro mobile d'exemple OFFICIEL fourni par
 * libphonenumber-js (garanti valide). Ainsi les tests couvrent tous les pays.
 */
import { getExampleNumber, isSupportedCountry, CountryCode } from "libphonenumber-js";
import examples from "libphonenumber-js/examples.mobile.json";
import {
  validatePhone,
  parseInitialValue,
  formatAsYouType,
  getPlaceholderForCountry,
  formatForDisplay,
} from "../MobileControl/utils/validation";
import { countries, Country } from "../MobileControl/utils/countries";

// ─────────────────────────────────────────────────────────────────────────────
// Outils
// ─────────────────────────────────────────────────────────────────────────────

/** Format E.164 : "+", 1er chiffre de 1 à 9, 15 chiffres maximum au total. */
const E164 = /^\+[1-9]\d{1,14}$/;

/** Retrouve un pays de countries.ts par son code ISO (ex. "FR"). */
const pays = (iso2: string): Country => {
  const c = countries.find((x) => x.iso2 === iso2);
  if (!c) throw new Error(`Pays ${iso2} absent de countries.ts`);
  return c;
};

/** Numéro mobile d'exemple officiel, en E.164 (ex. "+33612345678"), ou null. */
const exempleE164 = (iso2: string): string | null => {
  if (!isSupportedCountry(iso2 as CountryCode)) return null;
  const ex = getExampleNumber(iso2 as CountryCode, examples as never);
  return ex ? ex.number : null;
};

/** Ce que l'utilisateur tape après l'indicatif affiché (ex. "612345678"). */
const saisieLocale = (c: Country): string => {
  const e164 = exempleE164(c.iso2);
  if (!e164) throw new Error(`Pas d'exemple pour ${c.iso2}`);
  return e164.slice(c.dialCode.length);
};

/** Pays dont l'exemple officiel commence bien par l'indicatif de countries.ts. */
const paysCoherents = countries.filter((c) => {
  const e164 = exempleE164(c.iso2);
  return e164 !== null && e164.startsWith(c.dialCode);
});

// ─────────────────────────────────────────────────────────────────────────────
// 1. Cohérence des données de countries.ts
// ─────────────────────────────────────────────────────────────────────────────
describe("countries.ts : données des pays", () => {
  test.each(countries)("$name ($iso2) : pays connu de libphonenumber", (c) => {
    expect(isSupportedCountry(c.iso2 as CountryCode)).toBe(true);
  });

  // Si ce test échoue pour un pays, son indicatif dans countries.ts ne
  // correspond pas aux vrais numéros de ce pays (erreur dans les données).
  test.each(countries)("$name ($iso2) : l'indicatif $dialCode est le bon", (c) => {
    const e164 = exempleE164(c.iso2);
    expect(e164).not.toBeNull();
    expect(e164?.startsWith(c.dialCode)).toBe(true);
  });

  test("aucun code ISO en double", () => {
    const codes = countries.map((c) => c.iso2);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. validatePhone : un mobile valide, pour chaque pays
//    (les pays en échec au bloc 1 sont exclus ici pour ne pas doubler les erreurs)
// ─────────────────────────────────────────────────────────────────────────────
describe("validatePhone : mobile valide dans chaque pays", () => {
  test.each(paysCoherents)("$name : valide et converti en E.164", (c) => {
    const attendu = exempleE164(c.iso2);
    const r = validatePhone(saisieLocale(c), c.dialCode, c.iso2, c.name);

    expect(r.isValid).toBe(true);
    expect(r.errorMessage).toBeNull();
    expect(r.e164).toBe(attendu);
    expect(r.e164).toMatch(E164);
  });

  test.each(paysCoherents)("$name : espaces, points et tirets sont ignorés", (c) => {
    const local = saisieLocale(c);
    // On insère des séparateurs entre les chiffres : "612345678" → "6 1.2-3 4..."
    const separateurs = [" ", ".", "-"];
    const saisieSale = local
      .split("")
      .map((chiffre, i) => chiffre + separateurs[i % 3])
      .join("");

    const r = validatePhone(saisieSale, c.dialCode, c.iso2, c.name);
    expect(r.isValid).toBe(true);
    expect(r.e164).toBe(exempleE164(c.iso2));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. validatePhone : les erreurs, sur plusieurs pays
// ─────────────────────────────────────────────────────────────────────────────
describe("validatePhone : erreurs", () => {
  const echantillon = ["FR", "DE", "GB", "US", "BR", "JP", "IN", "AE"];

  test.each(echantillon)("%s : saisie vide ou sans chiffres → « required »", (iso2) => {
    const c = pays(iso2);
    for (const saisie of ["", "   ", "abc", "+-()"]) {
      const r = validatePhone(saisie, c.dialCode, c.iso2, c.name);
      expect(r.isValid).toBe(false);
      expect(r.e164).toBe("");
      expect(r.errorMessage).toBe("Phone number is required");
    }
  });

  test.each(echantillon)("%s : 3 chiffres → trop court", (iso2) => {
    const c = pays(iso2);
    const r = validatePhone(saisieLocale(c).slice(0, 3), c.dialCode, c.iso2, c.name);
    expect(r.isValid).toBe(false);
    expect(r.errorMessage).toBe("Phone number is too short");
  });

  test.each(echantillon)("%s : chiffres en trop → trop long", (iso2) => {
    const c = pays(iso2);
    const r = validatePhone(saisieLocale(c) + "123456789", c.dialCode, c.iso2, c.name);
    expect(r.isValid).toBe(false);
    expect(r.errorMessage).toBe("Phone number is too long");
  });

  // Bonne longueur, mais impossible : en Amérique du Nord (+1),
  // un numéro ne commence jamais par 0.
  test.each(["US", "CA"])("%s : bonne longueur mais numéro impossible → invalide", (iso2) => {
    const c = pays(iso2);
    const r = validatePhone("0234567890", c.dialCode, c.iso2, c.name);
    expect(r.isValid).toBe(false);
    expect(r.errorMessage).toBe(`Invalid ${c.name} phone number`);
  });

  test("le même numéro donne un E.164 différent selon le pays choisi", () => {
    const be = pays("BE");
    const fr = pays("FR");
    const rBe = validatePhone("470123456", be.dialCode, be.iso2, be.name);
    const rFr = validatePhone("470123456", fr.dialCode, fr.iso2, fr.name);
    expect(rBe.e164).toBe("+32470123456");
    expect(rFr.e164).toBe("+33470123456");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. validatePhone : le 0 national (« trunk prefix »)
// ─────────────────────────────────────────────────────────────────────────────
describe("validatePhone : saisie avec le 0 national", () => {
  // Dans ces pays, le 0 se tape en national mais disparaît en international.
  // validatePhone doit donner le même E.164 avec ou sans ce 0.
  test.each(["FR", "DE", "GB", "BE", "NL", "CH", "AT", "SE"])(
    "%s : avec ou sans le 0 → même E.164",
    (iso2) => {
      const c = pays(iso2);
      const sans0 = validatePhone(saisieLocale(c), c.dialCode, c.iso2, c.name);
      const avec0 = validatePhone("0" + saisieLocale(c), c.dialCode, c.iso2, c.name);
      expect(avec0.isValid).toBe(true);
      expect(avec0.e164).toBe(sans0.e164);
    }
  );

  // En Italie, le 0 des fixes fait partie du numéro : il doit être conservé.
  test("IT : fixe de Rome 06… → le 0 est conservé dans l'E.164", () => {
    const it = pays("IT");
    const r = validatePhone("0612345678", it.dialCode, it.iso2, it.name);
    expect(r.isValid).toBe(true);
    expect(r.e164).toBe("+390612345678");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. parseInitialValue : relecture de la valeur stockée en base
// ─────────────────────────────────────────────────────────────────────────────
describe("parseInitialValue : relecture", () => {
  // Aller-retour complet : E.164 en base → relecture → revalidation.
  // On doit retrouver le même pays et exactement le même E.164.
  test.each(paysCoherents)("$name : aller-retour sans perte", (c) => {
    const stocke = exempleE164(c.iso2) as string;
    const relu = parseInitialValue(stocke, countries);

    const paysAttendu = c.iso2 === "VA" ? "IT" : c.iso2;
    expect(relu.country.iso2).toBe(paysAttendu);

    const revalide = validatePhone(
      relu.localNumber,
      relu.country.dialCode,
      relu.country.iso2,
      relu.country.name
    );
    expect(revalide.e164).toBe(stocke);
  });

  // Indicatifs partagés entre plusieurs pays : la relecture doit retrouver le bon.
  test.each([
    ["US", "CA"],
    ["CA", "US"],
    ["RU", "KZ"],
    ["KZ", "RU"],
  ])("%s (indicatif partagé avec %s) : la relecture retrouve le bon pays", (iso2) => {
    const relu = parseInitialValue(exempleE164(iso2) as string, countries);
    expect(relu.country.iso2).toBe(iso2);
  });

  test("valeur vide → pays par défaut (1er de la liste), numéro vide", () => {
    for (const valeur of ["", "   "]) {
      const r = parseInitialValue(valeur, countries);
      expect(r.country).toBe(countries[0]);
      expect(r.localNumber).toBe("");
    }
  });

  // ⚠️ LIMITATION CONNUE : un numéro stocké sans "+" n'est pas relu.
  // Le champ s'affiche vide. Il faudra migrer les données en E.164 avant la prod.
  test.each(["06 12 34 56 78", "0612345678", "0033612345678"])(
    "ancien format %p → non relu (champ vide)",
    (valeur) => {
      const r = parseInitialValue(valeur, countries);
      expect(r.country).toBe(countries[0]);
      expect(r.localNumber).toBe("");
    }
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Affichage
// ─────────────────────────────────────────────────────────────────────────────
describe("Affichage", () => {
  test.each(countries)("$name : un numéro d'exemple grisé est proposé", (c) => {
    expect(getPlaceholderForCountry(c.iso2)).not.toBe("Enter phone number");
  });

  test("pays inconnu → texte par défaut", () => {
    expect(getPlaceholderForCountry("XX")).toBe("Enter phone number");
  });

  test.each(paysCoherents)("$name : la mise en forme ne perd aucun chiffre", (c) => {
    const local = saisieLocale(c);
    const affiche = formatAsYouType(local, c.iso2);
    expect(affiche.replace(/\D/g, "").endsWith(local)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. Corrections à faire (partie 4 de la todo)
//    "test.failing" = Jest s'ATTEND à ce que le test échoue pour l'instant.
//    Quand la correction sera faite, Jest le signalera :
//    remplacer alors "test.failing" par "test".
// ─────────────────────────────────────────────────────────────────────────────
describe("Correction", () => {
  test("la France est le pays par défaut", () => {
    expect(countries[0].iso2).toBe("FR");
  });

  test("IT : la relecture de +390612345678 conserve le 0", () => {
    const r = parseInitialValue("+390612345678", countries);
    expect(r.country.iso2).toBe("IT");
    expect(r.localNumber).toBe("0612345678");
  });
});

describe("formatForDisplay : affichage à droite de l'indicatif", () => {
  test.each([
    ["+33686497704",  "+33", "6 86 49 77 04"],
    ["+12125550142",  "+1",  "212 555 0142"],
    ["+46701234567",  "+46", "70 123 45 67"],
    ["+390612345678", "+39", "06 1234 5678"],   // Italie : le 0 reste
    ["+12684641234",  "+1",  "268 464 1234"],   // Antigua
  ])("%s avec %s → %p", (e164, dialCode, attendu) => {
    expect(formatForDisplay(e164, dialCode)).toBe(attendu);
  });

  test.each(paysCoherents)("$name : aucun chiffre perdu, pas d'indicatif en double", (c) => {
    const e164 = exempleE164(c.iso2) as string;
    const affiche = formatForDisplay(e164, c.dialCode);
    expect(c.dialCode.slice(1) + affiche.replace(/\D/g, "")).toBe(e164.slice(1));
  });

  test.each(["", "abc", "+33"])("valeur inutilisable %p → texte vide", (v) => {
    expect(formatForDisplay(v, "+33")).toBe("");
  });
});