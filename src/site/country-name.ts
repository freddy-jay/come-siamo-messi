// Il nome di un paese nella lingua della pagina, da un codice geografico di Eurostat. Eurostat
// scrive la Grecia EL, Intl la conosce come GR: la regola sta qui una volta sola, non in ogni
// modello che nomina i paesi (erano cinque copie). Foglia senza DOM.
export function countryName(locale: string, geo: string): string {
  return new Intl.DisplayNames([locale], { type: "region" }).of(geo === "EL" ? "GR" : geo) ?? geo;
}
