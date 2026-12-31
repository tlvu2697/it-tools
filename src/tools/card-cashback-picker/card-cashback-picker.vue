<script setup lang="ts">
import { useStorage } from '@vueuse/core';
import { fetchRates, getMccCategory, getOffers, getSheetId, isUnknownMcc, merchantsPerPage, searchMcc } from './card-cashback-picker.service';
import TruncatedText from './truncated-text.vue';

const sheetUrl = useStorage('card-cashback-picker:sheet-url', '');
const sheetId = computed(() => getSheetId(sheetUrl.value));

const data = ref<Awaited<ReturnType<typeof fetchRates>>>();
const error = ref('');
const loading = ref(false);
const check = reactive({ mcc: '', currency: 'VND', foreign: false });

let latestRequest = 0;
async function refresh() {
  const request = ++latestRequest;
  error.value = '';
  loading.value = !!sheetId.value;
  if (!sheetId.value) {
    data.value = undefined;
    return;
  }

  try {
    const result = await fetchRates(sheetId.value);
    if (request === latestRequest) {
      data.value = result;
    }
  }
  catch (e) {
    if (request === latestRequest) {
      data.value = undefined;
      error.value = `Could not read the sheet. Check that anyone with the link can view it. (${(e as Error).message})`;
    }
  }
  if (request === latestRequest) {
    loading.value = false;
  }
}
watch(sheetId, refresh, { immediate: true });

const percent = (rate?: number) => (rate === undefined ? '-' : `${(rate * 100).toFixed(2)}%`);

const mcc = computed(() => (/^\d{4}$/.test(check.mcc.trim()) ? Number(check.mcc) : undefined));
// Wait for a pause in typing before complaining; hides at once when the input changes
const settledMcc = refDebounced(computed(() => check.mcc.trim()), 600);
const hasBadLength = computed(() => !!settledMcc.value && settledMcc.value === check.mcc.trim() && mcc.value === undefined);
const isUnlisted = computed(() => mcc.value !== undefined && !data.value?.cashbacks[mcc.value]);
const currencyOptions = computed(() => Object.keys(data.value?.fees ?? {}));
const checkedOffers = computed(() => {
  if (!data.value || mcc.value === undefined) {
    return [];
  }
  const offers = getOffers({ ...check, mcc: mcc.value }, data.value);

  return offers.map(o => ({
    bank: o.result !== undefined && o.result === offers[0].result ? `${o.bank} (best)` : o.bank,
    cashback: percent(o.cashback),
    fee: percent(o.fee),
    result: percent(o.result),
  }));
});

const mccInfo = ref<{ code: string; category?: string; unknown: boolean }>();
watchDebounced(() => check.mcc.trim(), async (code) => {
  if (!/^\d{4}$/.test(code)) {
    return;
  }
  // A failed lookup proves nothing, so it neither describes nor flags the code
  const result = await searchMcc(code, 1).catch(() => undefined);
  if (code === check.mcc.trim()) {
    mccInfo.value = { code, category: result && getMccCategory(code, result.rows), unknown: !!result && isUnknownMcc(code, result) };
  }
}, { debounce: 400 });

const currentInfo = computed(() => (mccInfo.value?.code === check.mcc.trim() ? mccInfo.value : undefined));
// Your own sheet is trusted over the directory
const isSuspicious = computed(() => isUnlisted.value && !!currentInfo.value?.unknown);
// Shows nothing until the lookup answers, so the Default ranking does not flash before a warning
const isPending = computed(() => isUnlisted.value && !currentInfo.value);

const merchantQuery = ref('');
const searchedQuery = ref('');
const merchantPage = ref(1);
const merchants = ref<Awaited<ReturnType<typeof searchMcc>>>();
const merchantError = ref('');
const searching = ref(false);
async function loadMerchants(query: string, page: number) {
  if (!query || searching.value) {
    return;
  }

  searching.value = true;
  merchantError.value = '';
  try {
    merchants.value = await searchMcc(query, page);
    searchedQuery.value = query;
    merchantPage.value = page;
  }
  catch (e) {
    merchantError.value = `Could not search for the MCC. (${(e as Error).message})`;
  }
  searching.value = false;
}
const searchMerchants = () => loadMerchants(merchantQuery.value.trim(), 1);
</script>

<template>
  <div class="w-full">
    <c-input-text
      v-model:value="sheetUrl"
      label="Google Sheet link (saved in this browser)"
      placeholder="https://docs.google.com/spreadsheets/d/..."
      clearable
    />

    <c-alert v-if="sheetUrl && !sheetId" mt-4>
      This is not a Google Sheets link.
    </c-alert>
    <c-alert v-if="error" mt-4>
      {{ error }}
    </c-alert>

    <c-card v-if="data" title="Check an MCC" mt-4>
      <div flex items-end gap-4>
        <c-input-text v-model:value="check.mcc" :label="currentInfo?.category ? `MCC - ${currentInfo.category}` : 'MCC'" placeholder="e.g. 5411" min-w-0 flex-1 />
        <c-select v-model:value="check.currency" label="Currency" :options="currencyOptions" w-22 shrink-0 />
        <c-label label="Foreign" label-align="center" shrink-0>
          <n-checkbox
            v-model:checked="check.foreign" aria-label="Foreign"
            border="1 solid neutral-200 dark:neutral-700 rounded" h-34px w-full items-center justify-center
          />
        </c-label>
      </div>

      <div v-if="hasBadLength" mt-2 op-70 role="status">
        An MCC is exactly 4 digits.
      </div>

      <c-alert v-if="isSuspicious" type="warning" mt-4 role="alert">
        This MCC is not recognised. It may be wrong or fraudulent, so check it before you pay.
      </c-alert>
      <template v-else-if="checkedOffers.length && !isPending">
        <c-table
          mt-4
          :data="checkedOffers"
          :headers="{ bank: 'Bank', cashback: 'Cashback', fee: 'Fee', result: 'Result' }"
          description="Banks for the checked MCC"
        />
        <div v-if="isUnlisted" mt-4>
          This MCC is not in your MCCs tab, so the Default cashback applies.
        </div>
      </template>
    </c-card>

    <c-card title="Find an MCC" mt-4>
      <div flex items-center gap-2>
        <c-input-text v-model:value="merchantQuery" placeholder="Merchant name, e.g. Grab" flex-1 @keyup.enter="searchMerchants" />
        <c-button :disabled="searching || !merchantQuery.trim()" @click="searchMerchants">
          Search
        </c-button>
      </div>

      <c-alert v-if="merchantError" mt-4>
        {{ merchantError }}
      </c-alert>
      <div v-else-if="merchants?.rows.length === 0" mt-4>
        No merchant found.
      </div>
      <template v-else-if="merchants">
        <c-table
          class="merchants"
          mt-4
          :data="merchants.rows.map(({ name, code, cats }) => ({ name, category: cats[0] ?? '-', code }))"
          :headers="{ name: 'Merchant', category: 'Category', code: 'MCC' }"
          description="Merchants found"
        >
          <template #name="{ value, row }">
            <TruncatedText :text="value" />
            <div class="phone-category">
              <TruncatedText :text="row.category" />
            </div>
          </template>
          <template #category="{ value }">
            <TruncatedText :text="value" />
          </template>
          <template #code="{ value }">
            <!-- Also a button without a sheet, so rows keep the same height -->
            <c-button
              variant="text"
              :disabled="!data"
              :tabindex="data ? undefined : -1"
              :aria-label="data ? `Check MCC ${value}` : undefined"
              @click="check.mcc = value"
            >
              {{ value }}
            </c-button>
          </template>
        </c-table>
        <n-pagination
          v-if="merchants.total > merchantsPerPage"
          mt-4
          :page="merchantPage"
          :page-size="merchantsPerPage"
          :item-count="merchants.total"
          :disabled="searching"
          @update:page="(page: number) => loadMerchants(searchedQuery, page)"
        />
      </template>
    </c-card>

    <div v-if="sheetId" my-4 flex items-center gap-2>
      <c-button :disabled="loading" @click="refresh">
        Refresh
      </c-button>
      <c-button :href="`https://docs.google.com/spreadsheets/d/${sheetId}/edit`" target="_blank">
        Edit sheet
      </c-button>
    </div>
  </div>
</template>

<style lang="less" scoped>
// Fixed columns, so paging never re-wraps or resizes them
.merchants {
  :deep(table) {
    table-layout: fixed;
  }

  :deep(th), :deep(td) {
    padding-left: 12px;
    padding-right: 12px;
  }

  :deep(td) {
    padding-top: 6px;
    padding-bottom: 6px;
  }

  // Nothing to check against yet, but it should read as plain text, not as greyed out
  :deep(td .c-button.disabled) {
    opacity: 1;
    cursor: auto;
  }

  :deep(th:nth-child(1)) {
    width: 46%;
  }

  :deep(th:nth-child(3)) {
    width: 88px;
  }

  .phone-category {
    display: none;
    opacity: 0.6;
  }

  @media (max-width: 640px) {
    :deep(th:nth-child(1)) {
      width: auto;
    }

    :deep(th:nth-child(2)), :deep(td:nth-child(2)) {
      display: none;
    }

    .phone-category {
      display: block;
    }
  }
}
</style>
