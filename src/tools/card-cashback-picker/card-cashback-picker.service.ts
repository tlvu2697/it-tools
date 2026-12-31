export interface Payment { foreign: boolean; currency: string; mcc: number }
export interface Rates {
  banks: string[]
  fees: Record<string, Record<string, number | undefined>>
  cashbacks: Record<number, Record<string, number | undefined>>
}
export interface Offer { bank: string; fee?: number; cashback?: number; result?: number }

type Cell = string | number | boolean | undefined;
export interface Table { labels: string[]; rows: Cell[][] }

export function getSheetId(url: string) {
  return url.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/)?.[1];
}

export function parseGvizResponse(text: string): Table {
  // The JSON comes wrapped in a JavaScript callback
  const { status, table } = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  if (status !== 'ok') {
    throw new Error('Google Sheets rejected the request');
  }

  return {
    labels: table.cols.map((col: { label: string }) => col.label.trim()),
    rows: table.rows.map(({ c }: { c: ({ v: Cell | null } | null)[] }) => c.map(cell => cell?.v ?? undefined)),
  };
}

// Google returns the first tab when a tab name is unknown, so check the headers
function assertColumns({ labels }: Table, tab: string, expected: string[]) {
  const missing = expected.filter(label => !labels.includes(label));
  if (missing.length > 0) {
    throw new Error(`Tab "${tab}" is missing or has no column: ${missing.join(', ')}`);
  }
}

const toRate = (value: Cell) => (typeof value === 'number' ? value : undefined);

export function buildRates({ fees, mccs }: { fees: Table; mccs: Table }): Rates {
  assertColumns(mccs, 'MCCs', ['Cashback']);

  // MCCs tab layout: category, MCC, then one column per bank
  const banks = mccs.labels.slice(2).filter(Boolean);
  assertColumns(fees, 'Foreign Fee', banks);
  const byBank = (table: Table, row: Cell[]) =>
    Object.fromEntries(banks.map(bank => [bank, toRate(row[table.labels.indexOf(bank)])]));

  return {
    banks,
    fees: Object.fromEntries(fees.rows.map(row => [String(row[0]), byBank(fees, row)])),
    cashbacks: Object.fromEntries(mccs.rows.filter(row => typeof row[1] === 'number').map(row => [row[1], byBank(mccs, row)])),
  };
}

// Best result first; banks with a missing rate go last
export function getOffers({ foreign, currency, mcc }: Payment, { banks, fees, cashbacks }: Rates): Offer[] {
  return banks
    .map((bank) => {
      const fee = foreign ? fees[currency]?.[bank] : 0;
      // An unlisted MCC gets the "Default" row, stored as MCC 0
      const cashback = (cashbacks[mcc] ?? cashbacks[0])?.[bank];
      const result = fee === undefined || cashback === undefined ? undefined : cashback - fee;
      return { bank, fee, cashback, result };
    })
    .sort((a, b) => (b.result ?? Number.NEGATIVE_INFINITY) - (a.result ?? Number.NEGATIVE_INFINITY));
}

export async function fetchRates(sheetId: string) {
  const fetchTab = async (tab: string) => {
    const response = await fetch(
      `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(tab)}`,
      { cache: 'no-store' },
    );
    if (!response.ok) {
      throw new Error(`Google Sheets answered ${response.status}`);
    }
    return parseGvizResponse(await response.text());
  };

  const [fees, mccs] = await Promise.all(['Foreign Fee', 'MCCs'].map(fetchTab));
  return buildRates({ fees, mccs });
}

export interface Merchant { id: number; name: string; code: string; cats: string[] }
export const merchantsPerPage = 10;

// Goes through the proxy in vite.config.ts, as browsers cannot set the Referer header
export async function searchMcc(query: string, page: number): Promise<{ total: number; rows: Merchant[] }> {
  const response = await fetch(`/api/mcc?${new URLSearchParams({ q: query, page: String(page), per: String(merchantsPerPage) })}`);
  if (!response.ok) {
    throw new Error(`rcgv.vn answered ${response.status}`);
  }
  return response.json();
}

// The search also matches merchant names, and some rows have no category
export function getMccCategory(code: string, rows: Merchant[]) {
  return rows.find(row => row.code === code && row.cats.length > 0)?.cats[0];
}

// Only certain when every match was returned and none has this code
export function isUnknownMcc(code: string, { total, rows }: { total: number; rows: Merchant[] }) {
  return total <= rows.length && rows.every(row => row.code !== code);
}
