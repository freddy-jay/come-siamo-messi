// L'indirizzo del sito, in un posto solo, per gli script e i test che lo scrivono o lo cercano:
// la sitemap, IndexNow, i Dataset JSON-LD, i resoconti di Search Console e di Bing. Non sta
// nell'ambiente perché non è un segreto e non cambia fra un computer e l'altro: un valore che
// mancasse in CI o su Vercel romperebbe la build senza motivo. Le chiavi, quelle sì, stanno solo
// nell'ambiente (GSC_SERVICE_ACCOUNT_JSON, BING_WEBMASTER_KEY).

// Il dominio registrato, come lo nominano le proprietà di Search Console (sc-domain:) e Bing.
export const SITE_DOMAIN = "comesiamomessi.it";
// La forma canonica di ogni URL: https, www, senza barra finale (vercel.json).
export const SITE_ORIGIN = `https://www.${SITE_DOMAIN}`;
