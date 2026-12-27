import { MONTHLY_CODE } from "../../scripts/sync-debt.ts";

export interface MonthlyDebtValue {
  readonly data: string;
  readonly value: string;
}

// La risposta dell'API della Banca d'Italia per la serie mensile del debito, com'era il 25 dicembre 2026.
export function monthlyDebtBody(
  values: readonly MonthlyDebtValue[] = [
    { data: "2026-10-31 00:00:00", value: "3252844.3" },
    { data: "2026-09-30 00:00:00", value: "3211623" }
  ],
  cubeId: string = MONTHLY_CODE
): string {
  return JSON.stringify({ data: { values }, structure: { cubeId, sourceType: "BDS" } });
}
