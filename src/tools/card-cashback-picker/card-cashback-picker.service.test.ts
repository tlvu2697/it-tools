import { describe, expect, it } from 'vitest';
import { buildRates, getMccCategory, getOffers, getSheetId, isUnknownMcc, parseGvizResponse } from './card-cashback-picker.service';

const fees = { labels: ['Fee', 'UOB', 'VCB'], rows: [['VND', 0.0088, 0.011]] };
const mccs = { labels: ['Cashback', '', 'UOB', 'VCB'], rows: [['Default', 0, 0.003, 0.005], ['Subscription', 4899, 0.05, 0.005]] };

describe('card-cashback-picker', () => {
  const rates = buildRates({ fees, mccs });

  it('ranks banks by cashback minus foreign fee', () => {
    const [best, second] = getOffers({ foreign: true, currency: 'VND', mcc: 4899 }, rates);
    expect(best.bank).toBe('UOB');
    expect(best.result).toBeCloseTo(0.0412);
    expect(second.result).toBeCloseTo(-0.006);
  });

  it('charges no fee on domestic payments and falls back to the default cashback', () => {
    expect(getOffers({ foreign: false, currency: 'VND', mcc: 1234 }, rates)[0]).toEqual({ bank: 'VCB', fee: 0, cashback: 0.005, result: 0.005 });
  });

  it('leaves the result empty when a rate is unknown', () => {
    expect(getOffers({ foreign: true, currency: 'EUR', mcc: 4899 }, rates)[0].result).toBeUndefined();
  });

  it('rejects a wrong tab', () => {
    expect(() => buildRates({ fees: { labels: ['Vendor', 'Bank'], rows: [] }, mccs })).toThrow('Fee');
  });

  it('accepts any title above the currency column', () => {
    expect(buildRates({ fees: { ...fees, labels: ['Foreign Fee', 'UOB', 'VCB'] }, mccs }).fees.VND?.UOB).toBe(0.0088);
  });

  it('takes the category from a row with the same code', () => {
    const rows = [
      { id: 1, name: 'Shop 4121', code: '5411', cats: ['Food'] },
      { id: 2, name: 'Taxi', code: '4121', cats: [] },
      { id: 3, name: 'Taxi', code: '4121', cats: ['Transport'] },
    ];
    expect(getMccCategory('4121', rows)).toBe('Transport');
    expect(getMccCategory('9999', rows)).toBeUndefined();
  });

  it('flags a code only when no merchant can have it', () => {
    const shop = { id: 1, name: 'Shop 1112', code: '5411', cats: [] };
    expect(isUnknownMcc('1112', { total: 0, rows: [] })).toBe(true);
    expect(isUnknownMcc('1112', { total: 1, rows: [shop] })).toBe(true);
    expect(isUnknownMcc('5411', { total: 1, rows: [shop] })).toBe(false);
    expect(isUnknownMcc('1112', { total: 9, rows: [shop] })).toBe(false);
  });

  it('reads the sheet link and response', () => {
    expect(getSheetId('https://docs.google.com/spreadsheets/d/a-b_1/edit?usp=sharing')).toBe('a-b_1');
    expect(getSheetId('https://example.com/spreadsheets/d/a')).toBeUndefined();
    expect(parseGvizResponse('/*O_o*/\ng.setResponse({"status":"ok","table":{"cols":[{"label":"A"}],"rows":[{"c":[null]}]}});'))
      .toEqual({ labels: ['A'], rows: [[undefined]] });
  });
});
