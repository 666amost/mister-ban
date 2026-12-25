<script setup lang="ts">
const props = defineProps<{
  months: { month: number; qty_ban: number; omzet: number }[];
  year: number;
  currentMonth: string;
}>();

const metric = ref<"qty_ban" | "omzet">("qty_ban");
const labels = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const rows = computed(() => labels.map((label, index) => {
  const month = index + 1;
  const date = `${props.year}-${String(month).padStart(2, "0")}`;
  const totals = props.months.find((row) => row.month === month);
  return {
    label,
    current: date === props.currentMonth,
    future: date > props.currentMonth,
    value: totals?.[metric.value] ?? 0,
  };
}));
const maximum = computed(() => Math.max(1, ...rows.value.map((row) => row.value)));
const number = new Intl.NumberFormat("id-ID");
</script>

<template>
  <div class="metrics">
    <button class="mb-btn" type="button" :aria-pressed="metric === 'qty_ban'" @click="metric = 'qty_ban'">QTY Ban</button>
    <button class="mb-btn" type="button" :aria-pressed="metric === 'omzet'" @click="metric = 'omzet'">Omzet</button>
  </div>
  <p v-if="!months.length" role="status">Belum ada penjualan pada tahun {{ year }}.</p>
  <template v-else>
    <ol class="months" :aria-label="metric === 'qty_ban' ? 'Jumlah ban terjual per bulan' : 'Omzet per bulan'">
      <li v-for="row in rows" :key="row.label" :class="{ current: row.current, future: row.future }">
        <span>{{ row.label }}{{ row.current ? '*' : '' }}</span>
        <div class="track" aria-hidden="true">
          <div class="bar" :style="{ width: (row.value / maximum) * 100 + '%' }" />
        </div>
        <strong v-if="row.future" aria-label="Bulan mendatang">—</strong>
        <strong v-else>{{ metric === 'omzet' ? 'Rp ' : '' }}{{ number.format(row.value) }}{{ metric === 'qty_ban' ? ' unit' : '' }}</strong>
      </li>
    </ol>
    <small v-if="rows.some(row => row.current)">* Bulan berjalan, data masih bertambah.</small>
  </template>
</template>

<style scoped>
.metrics {
  display: flex;
  gap: 8px;
}
.metrics button[aria-pressed="true"] {
  background: var(--mb-nav-selected-fill);
  border-color: var(--mb-nav-selected-border);
  color: var(--mb-nav-selected-ink);
}
.months {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 14px 12px;
  padding: 0;
  margin: 20px 0 12px;
  list-style: none;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
li {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: center;
}
strong {
  text-align: right;
}
.track, .bar {
  height: 12px;
  border-radius: 6px;
  background: var(--mb-surface2);
}
.bar {
  background: #36b978;
}
.current .bar {
  background: #5497ed;
}
.future, small {
  color: var(--mb-muted);
}
</style>
