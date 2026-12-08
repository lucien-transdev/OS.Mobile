/**
 * PhoneValidationBanner.js — bandeau WARNING en haut de la fiche
 * quand un numéro de téléphone est invalide. Ne bloque JAMAIS l'enregistrement.
 * Nécessite libphonenumber.min.js chargé AVANT ce script (objet global "libphonenumber").
 */
var TDV = window.TDV || {};

TDV.PhoneValidationBanner = (function () {
  "use strict";

  var DEFAULT_COUNTRY = "FR";   // comme le PCF : numéro sans "+" → lu comme français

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
    var bannerId = "tdv_phone_" + fieldName;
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
      "The phone number in field " + label + " seems invalid.",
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