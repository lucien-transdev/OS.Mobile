/**
 * PhoneValidationBanner.js — bandeau WARNING en haut de la fiche
 * quand un numéro de téléphone est invalide. Ne bloque JAMAIS l'enregistrement.
 * Nécessite libphonenumber.min.js chargé AVANT ce script (objet global "libphonenumber").
 */
var TDV = window.TDV || {};

TDV.PhoneValidationBanner = (function () {
  "use strict";

  var DEFAULT_COUNTRY = "FR";   // comme le PCF : numéro sans "+" → lu comme français

    var RESX_NAME = "tran_/strings/PhoneValidation";   // nom du .resx, sans langue ni extension

  // Textes anglais de secours (si la clé manque dans le .resx de l'utilisateur)
  var DEFAULT_TEXTS = {
    PhoneBanner_Invalid: "The phone number in field {0} is invalid."
  };

  /** Remplace {0}, {1}… par les arguments. */
  function fillPlaceholders(text, args) {
    return text.replace(/\{(\d+)\}/g, function (match, i) {
      return args[i] !== undefined ? args[i] : match;
    });
  }

  /** Texte traduit dans la langue de l'utilisateur (avec secours en anglais). */
  function translate(key, args) {
    var text;
    try {
      text = Xrm.Utility.getResourceString(RESX_NAME, key);
    } catch (e) {
      console.warn("RESX " + RESX_NAME + " introuvable : " + (e && e.message ? e.message : e));
      text = null;   // Xrm indisponible ou erreur → on prendra le secours
    }
    if (!text || text === key) {
      text = DEFAULT_TEXTS[key];
    }
    return fillPlaceholders(text, args || []);
  }

  /** true si le numéro est valide (même règle que le PCF). */
  function isPhoneValid(value) {
    try {
      var text = value.trim();
      var parsed = text.startsWith("+")
        ? libphonenumber.parsePhoneNumberWithError(text)
        : libphonenumber.parsePhoneNumberWithError(text, DEFAULT_COUNTRY);
      return parsed.isValid();
    } catch (e) {
      return false;   // illisible ("abc", indicatif inconnu…) → invalide
    }
  }

  /** Vérifie un champ et affiche / retire son bandeau. */
    function checkPhoneField(formContext, fieldName) {
    var bannerId = "tran_phone_" + fieldName;
    var value = formContext.getAttribute(fieldName).getValue();

    // Cas 1 : champ vide → pas de bandeau
    if (!value) {
      formContext.ui.clearFormNotification(bannerId);
      return;
    }

    // Cas 2 : numéro valide → pas de bandeau
    if (isPhoneValid(value)) {
      formContext.ui.clearFormNotification(bannerId);
      return;
    }

    // Cas 3 : numéro invalide → bandeau WARNING avec le libellé du champ
    var label = formContext.getControl(fieldName).getLabel();
    formContext.ui.setFormNotification(
      translate("PhoneBanner_Invalid", [label]),
      "WARNING",
      bannerId
    );
  }
  
    /** Appelée par Dynamics quand un champ téléphone change. */
  function onPhoneChange(executionContext) {
    var formContext = executionContext.getFormContext();
    var fieldName = executionContext.getEventSource().getName();
    checkPhoneField(formContext, fieldName);
  }

  /**
   * OnLoad du formulaire.
   * @param executionContext  donné par Dynamics (case « Passer le contexte d'exécution » cochée)
   * @param fieldList         liste des champs, ex. "mobilephone,telephone1"
   */
  function onLoad(executionContext, fieldList) {
    var formContext = executionContext.getFormContext();
    var fieldNames = (fieldList || "").split(",");

    for (var i = 0; i < fieldNames.length; i++) {
      var fieldName = fieldNames[i].trim();
      var attribute = formContext.getAttribute(fieldName);
      if (!attribute) continue;      // champ absent de ce formulaire → on passe au suivant

      // ① Vérifier maintenant (bandeau à l'ouverture)
      checkPhoneField(formContext, fieldName);

      // ② S'abonner aux changements, une seule fois
      attribute.removeOnChange(onPhoneChange);
      attribute.addOnChange(onPhoneChange);
    }
  }
  // Ce qu'on rend visible à l'extérieur (le reste reste privé)
  return {
    onLoad: onLoad,
    checkPhoneField: checkPhoneField
  };
})();