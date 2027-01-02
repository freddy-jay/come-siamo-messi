// L'anno più recente di ogni dataset che la mappa delle fonti di /catalogo cita, letto dallo snapshot:
// «di che anno sono i dati?» è la domanda che resta a chi vede solo la data di lettura. Foglia senza DOM,
// usata da sources-model.ts. Una chiave sconosciuta ferma lo script invece di lasciare un anno sbagliato;
// null vuol dire che il dataset non misura un anno (norme, governi, confini e punti di una carta).
import { PortalError, assertNever } from "./errors.ts";
import type { SnapshotFile, SourceSnapshots } from "./sources-model.ts";
import { SPENDING_SERIES, TAX_ITEM_KEYS } from "./types.ts";
import type { EuropeMetric, EuropeUnit, EuropeWireSnapshot, PensionCountry, PensionsSnapshot } from "./types.ts";

interface YearRow {
  readonly year: number;
}

function unknownKey(file: SnapshotFile, key: string): PortalError {
  return new PortalError(`${file}: manca l'anno più recente del dataset «${key}»`);
}

function lastYear<Row extends YearRow>(rows: readonly Row[], published: (row: Row) => boolean = () => true): number {
  const years = rows.filter(published).map(row => row.year);
  if (!years.length) throw new PortalError("Una serie citata nella mappa delle fonti non ha nessun anno pubblicato");
  return Math.max(...years);
}

// «2026-Q2» e «2025»: l'anno sta nelle prime quattro cifre.
function lastPeriod(periods: readonly string[]): number {
  const year = Number(periods.at(-1)?.slice(0, 4));
  if (!Number.isInteger(year)) throw new PortalError("Una serie citata nella mappa delle fonti non ha periodi");
  return year;
}

// L'ultimo anno con un valore per l'Italia: gli anni in coda senza valore non sono dati.
function lastItalian(snapshot: EuropeWireSnapshot, metric: EuropeMetric, unit: EuropeUnit): number {
  const series = snapshot.series[metric]?.[unit]?.["IT"];
  const published = series?.values.flatMap((value, index) => (value === null ? [] : [series.from + index])) ?? [];
  if (!published.length) throw new PortalError(`Nessun valore per l'Italia in ${metric} ${unit}`);
  return Math.max(...published);
}

function pensionYear(data: PensionsSnapshot, key: string): number {
  const country = (geo: PensionCountry, field: "beneficiaries" | "employed" | "expenditure"): number =>
    lastYear(data.countries, row => row.geo === geo && row[field] !== null);
  switch (key) {
    case "gdpShareItaly":
      return lastYear(data.gdpShare, row => row.italy !== null);
    case "gdpShareEu27":
      return lastYear(data.gdpShare, row => row.eu27 !== null);
    case "expenditureTotal":
      return lastYear(data.expenditure);
    case "expenditureOldAge":
      return lastYear(data.expenditure, row => row.oldAge !== null);
    case "expenditureSurvivors":
      return lastYear(data.expenditure, row => row.survivors !== null);
    case "expenditureDisability":
      return lastYear(data.expenditure, row => row.disability !== null);
    case "receiptsTotal":
    case "receiptsContributions":
    case "receiptsGeneralGovernment":
    case "receiptsOther":
      return lastYear(data.receipts);
    case "beneficiariesTotal":
      return country("IT", "beneficiaries");
    case "beneficiariesFR":
      return country("FR", "beneficiaries");
    case "beneficiariesDE":
      return country("DE", "beneficiaries");
    case "beneficiariesES":
      return country("ES", "beneficiaries");
    case "employed":
      return country("IT", "employed");
    case "employedFR":
      return country("FR", "employed");
    case "employedDE":
      return country("DE", "employed");
    case "employedES":
      return country("ES", "employed");
    case "expenditureFR":
      return country("FR", "expenditure");
    case "expenditureDE":
      return country("DE", "expenditure");
    case "expenditureES":
      return country("ES", "expenditure");
    default:
      throw unknownKey("pensions.json", key);
  }
}

export function sourceYear(data: SourceSnapshots, file: SnapshotFile, key: string): number | null {
  switch (file) {
    case "state-account.json":
      return data[file].coverage.latestActualYear;
    case "execution.json":
      return key === "revenue-collection" ? lastYear(data[file].revenueCollection) : lastYear(data[file].budgetExecution);
    case "inflation.json":
      return data[file].latestYear;
    case "debt.json": {
      const debt = data[file];
      if (key.startsWith("stock")) return lastYear(debt.stock);
      if (key.startsWith("holder")) return lastYear(debt.holders);
      if (key.startsWith("instrument")) return lastYear(debt.instruments);
      if (key.startsWith("maturity")) return lastYear(debt.maturity);
      if (key === "interestPaid") return lastYear(debt.interest);
      if (key === "monthly") return Number(debt.monthly.date.slice(0, 4));
      throw unknownKey(file, key);
    }
    case "europe-debt.json":
      if (key === "debt_PC_GDP") return lastItalian(data[file], "debt", "PC_GDP");
      if (key === "debt_MIO_EUR") return lastItalian(data[file], "debt", "MIO_EUR");
      if (key === "populationJanuary") return lastItalian(data[file], "populationJanuary", "NR");
      throw unknownKey(file, key);
    case "europe.json":
      if (key === "spending_PC_GDP") return lastItalian(data[file], "TOTAL", "PC_GDP");
      // In euro la citano le pagine che mettono sanità e istruzione accanto agli interessi.
      if (key === "spending_MIO_EUR") return Math.min(lastItalian(data[file], "GF07", "MIO_EUR"), lastItalian(data[file], "GF09", "MIO_EUR"));
      throw unknownKey(file, key);
    case "come-va.json": {
      const snapshot = data[file];
      if (key === "employmentRate" || key === "activityRate") return lastPeriod(snapshot.labour.quarters);
      if (key === "gdp") return lastPeriod(snapshot.gdp.quarters);
      if (key === "taxes") return lastPeriod(snapshot.taxes.years);
      if (key === "corporateTaxes") return lastPeriod(snapshot.corporateTaxes.years);
      if (key === "governments") return null;
      throw unknownKey(file, key);
    }
    case "pensions.json":
      return pensionYear(data[file], key);
    case "population-grid.json":
      return data[file].year;
    case "income-map.json":
      return key === "borders" ? null : data[file].taxYear;
    case "italians-abroad.json":
      if (key === "graduates") return lastYear(data[file].graduates.leavers);
      if (key === "residentGraduates") return lastYear(data[file].graduates.residents);
      return key === "places" ? null : data[file].year;
    case "world-shapes.json":
      return null;
    case "territorial-accounts.json":
      return Math.max(...data[file].years);
    case "irpef.json":
    case "income.json":
      return data[file].taxYear;
    case "euro-journey.json": {
      const journey = data[file];
      if (key === "earnings") return lastYear(journey.cases.flatMap(item => item.years));
      if (key === "taxes" || key === "consumption") return lastYear(journey.consumption);
      if (key === "spending") return journey.spending.year;
      if (key === "countries") return journey.countries.year;
      if (key === "oilBulletin") return Number(journey.fuel.latest.date.slice(0, 4));
      return null;
    }
    case "wealth.json":
      return lastYear(data[file].series);
    case "inequality.json": {
      const snapshot = data[file];
      if (key === "ratio") return lastYear(snapshot.ratio.italy);
      if (key === "shares") return lastYear(Object.values(snapshot.shares).flat());
      if (key === "meanIncome") return lastYear(snapshot.meanIncome);
      if (key === "poverty") return lastYear(snapshot.poverty.italy);
      if (key === "threshold") return lastYear(Object.values(snapshot.threshold).flat());
      throw unknownKey(file, key);
    }
    case "savings-debt.json": {
      const snapshot = data[file];
      if (key === "balances" || key === "gdp") return lastYear(snapshot.balances.italy);
      if (key === "saving" || key === "debt") return snapshot.countries.year;
      if (key === "households") return snapshot.households.year;
      if (key === "householdRate") return lastYear(snapshot.householdRate.years);
      if (key === "householdBonds") return lastYear(snapshot.householdBonds);
      if (key === "interest") return lastYear(snapshot.interest.years);
      if (key === "budget" || key === "consumerPrices") return lastYear(snapshot.householdBudget.years);
      throw unknownKey(file, key);
    }
    case "wages.json":
      if (key === "wages") return lastYear(data[file].wages.italy);
      if (key === "prices") return lastYear(data[file].prices.italy);
      throw unknownKey(file, key);
    case "public-spending.json": {
      const series = SPENDING_SERIES.find(id => id === key);
      if (series === undefined) throw unknownKey(file, key);
      return lastYear(data[file].series[series].italy);
    }
    case "tax-items.json": {
      const item = TAX_ITEM_KEYS.find(id => id === key);
      if (item === undefined) throw unknownKey(file, key);
      return lastYear(data[file].items[item].italy);
    }
    case "growth-rates.json": {
      const { years, perPerson, perHour } = data[file];
      if (key !== "perPerson" && key !== "perHour") throw unknownKey(file, key);
      const italy = (key === "perPerson" ? perPerson : perHour)["IT"]?.values ?? [];
      return lastYear(years.flatMap((year, index) => (italy[index] == null ? [] : [{ year }])));
    }
    case "inactivity.json":
      if (key === "reasons") return lastPeriod(data[file].quarters.map(row => row.quarter));
      if (key === "unemploymentRate") return lastPeriod(Object.keys(data[file].unemployment).sort());
      throw unknownKey(file, key);
    case "speed-cameras.json":
      if (key === "census" || key === "regions") return Number(data[file].census.date.slice(0, 4));
      if (key === "fines") return data[file].yearly.at(-1)?.year ?? null;
      if (key === "law" || key === "points" || key === "tolerance" || key === "freeze") return null;
      throw unknownKey(file, key);
    case "comuni.json":
      if (key === "population") return lastYear(data[file].series);
      return key === "registry" || key === "borders" ? null : data[file].year;
    case "comuni-elenco.json":
    case "comuni-transfers.json":
      return data[file].year;
    default:
      return assertNever(file, "Snapshot nella mappa delle fonti");
  }
}
