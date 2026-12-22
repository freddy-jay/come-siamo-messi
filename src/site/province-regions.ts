// La regione di ogni provincia, per sigla: i file dei redditi (income-map.json) danno solo la sigla.
// Foglia senza DOM.

export const PROVINCES = {
  Piemonte: "AL AT BI CN NO TO VB VC",
  "Valle d’Aosta": "AO",
  Lombardia: "BG BS CO CR LC LO MB MI MN PV SO VA",
  "Trentino-Alto Adige": "BZ TN",
  Veneto: "BL PD RO TV VE VI VR",
  "Friuli-Venezia Giulia": "GO PN TS UD",
  Liguria: "GE IM SP SV",
  "Emilia-Romagna": "BO FC FE MO PC PR RA RE RN",
  Toscana: "AR FI GR LI LU MS PI PO PT SI",
  Umbria: "PG TR",
  Marche: "AN AP FM MC PU",
  Lazio: "FR LT RI RM VT",
  Abruzzo: "AQ CH PE TE",
  Molise: "CB IS",
  Campania: "AV BN CE NA SA",
  Puglia: "BA BR BT FG LE TA",
  Basilicata: "MT PZ",
  Calabria: "CS CZ KR RC VV",
  Sicilia: "AG CL CT EN ME PA RG SR TP",
  Sardegna: "CA NU OR SS SU"
} as const;

const REGION_OF: ReadonlyMap<string, string> = new Map(
  Object.entries(PROVINCES).flatMap(([region, codes]) => codes.split(" ").map((code): [string, string] => [code, region]))
);

export function regionOf(province: string): string | undefined {
  return REGION_OF.get(province);
}
