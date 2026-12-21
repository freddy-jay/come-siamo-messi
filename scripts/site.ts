// Gli indirizzi, in un posto solo: quello del sito, per gli script e i test che lo scrivono o lo
// cercano (la sitemap, IndexNow, i Dataset JSON-LD, i resoconti di ricerca), e quelli dei servizi
// esterni che gli script SEO chiamano. Non stanno nell'ambiente perché non sono segreti e non
// cambiano fra un computer e l'altro: un valore che mancasse in CI o su Vercel romperebbe il
// lavoro senza motivo. Le chiavi, quelle sì, stanno solo nell'ambiente
// (GSC_SERVICE_ACCOUNT_JSON, BING_WEBMASTER_KEY). Le fonti dei dati (BDAP, Eurostat…) restano
// negli script di sync, ciascuna con il suo controllo OFFICIAL_HOST.

// Il dominio registrato, come lo nominano le proprietà di Search Console (sc-domain:) e Bing.
export const SITE_DOMAIN = "comesiamomessi.it";
// La forma canonica di ogni URL: https, www, senza barra finale (vercel.json).
export const SITE_ORIGIN = `https://www.${SITE_DOMAIN}`;

// Google: il token OAuth dell'account di servizio, l'API di Search Console, l'ambito di sola lettura.
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const SEARCH_CONSOLE_API = "https://searchconsole.googleapis.com/webmasters/v3";
export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
// Bing Webmaster Tools, API JSON con la chiave nell'indirizzo.
export const BING_WEBMASTER_API = "https://ssl.bing.com/webmaster/api.svc/json";
// IndexNow: l'indirizzo comune, che inoltra a Bing, Yandex e agli altri motori aderenti.
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
// L'API di GitHub, per trovare il deploy di produzione precedente.
export const GITHUB_API = "https://api.github.com";
