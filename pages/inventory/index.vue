<script setup lang="ts">
import { onMounted } from "vue"

definePageMeta({ middleware: "admin" })

type InventoryAdjustmentHistoryEntry = {
  id: string
  txn_at: string
  qty_delta: number
  created_by: string | null
  note: string | null
}

type InventoryRow = {
  product_id: string
  sku: string
  name: string
  size: string
  brand: string
  product_type: string
  qty_on_hand: number
  avg_unit_cost: number
  sell_price: number | null
  max_stock: number | null
  default_max_stock: number | null
  temporary_max_stock: number | null
  last_adj_at: string | null
  last_adj_qty_delta: number | null
  last_adj_by: string | null
  adjustment_history: InventoryAdjustmentHistoryEntry[]
  price_updated_at: string | null
  price_updated_by: string | null
}

type InventorySummary = {
  ban_qty: number
  sparepart_qty: number
  cairan_qty: number
  ban_dalam_qty: number
  oli_qty: number
}

type CategoryFilter = "BAN" | "SPAREPART" | "CAIRAN" | "BAN_DALAM" | "OLI" | null

const me = useMe()
const storeCtx = useStoreContext()

const items = ref<InventoryRow[]>([])
const summary = ref<InventorySummary>({
  ban_qty: 0,
  sparepart_qty: 0,
  cairan_qty: 0,
  ban_dalam_qty: 0,
  oli_qty: 0,
})
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)
const q = ref("")
const searchInput = ref<HTMLInputElement | null>(null)
let inventoryRequest: AbortController | undefined
const pageLimit = ref(50)
const pageOffset = ref(0)
const currentPage = ref(1)
const hasMore = ref(true)
const pageInput = ref(1)
const categoryFilter = ref<CategoryFilter>(null)

const priceEditMode = ref(false)
const priceDrafts = ref<Record<string, number>>({})
const priceDirty = ref<Set<string>>(new Set())
const priceSaveLoading = ref(false)
const priceSaveError = ref<string | null>(null)

const lowStockOnly = ref(false)
const lowStockCount = ref(0)
const temporaryStockOnly = ref(false)

type MaxStockEditMode = "default" | "temporary"
const maxStockEditMode = ref<MaxStockEditMode | null>(null)
const maxStockDrafts = ref<Record<string, number | null>>({})
const maxStockDirty = ref<Set<string>>(new Set())
const maxStockSaveLoading = ref(false)
const maxStockSaveError = ref<string | null>(null)
const rollbackLoadingId = ref<string | null>(null)
const rollbackError = ref<{ productId: string; message: string } | null>(null)
const maxStockBusy = computed(() => maxStockSaveLoading.value || rollbackLoadingId.value !== null)
const exportingPdf = ref(false)
const showBrandPicker = ref(false)
const brandPickerLoading = ref(false)
const brandPickerAllItems = ref<LowStockExportRow[]>([])
const selectedBrands = ref<Set<string>>(new Set())

const adjustingId = ref<string | null>(null)
const adjQtyDelta = ref(0)
const adjUnitCost = ref<number | null>(null)
const adjNote = ref("")
const adjLoading = ref(false)
const adjError = ref<string | null>(null)

const activeEditorTooltip = ref<{ productId: string; type: "adj" | "price" } | null>(null)

function maskEmail(email: string | null): string {
  if (!email) return "Akun dihapus"
  const atIdx = email.indexOf("@")
  if (atIdx <= 0) return email
  return email.slice(0, atIdx) + "@XXX"
}

function toggleEditorTooltip(productId: string, type: "adj" | "price") {
  if (activeEditorTooltip.value?.productId === productId && activeEditorTooltip.value?.type === type) {
    activeEditorTooltip.value = null
  } else {
    activeEditorTooltip.value = { productId, type }
  }
}

function rupiah(value: number) {
  return value.toLocaleString("id-ID")
}

function formatNumber(value: number) {
  return value.toLocaleString("id-ID")
}

function formatDate(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "2-digit" })
    + " "
    + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
}

function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
}

function productDisplayName(brand: string, name: string) {
  const brandTrimmed = brand.trim()
  const nameTrimmed = name.trim()

  if (!brandTrimmed) return nameTrimmed
  if (!nameTrimmed) return brandTrimmed

  const brandNormalized = normalizeText(brandTrimmed)
  const nameNormalized = normalizeText(nameTrimmed)
  if (nameNormalized === brandNormalized || nameNormalized.startsWith(`${brandNormalized} `)) {
    return nameTrimmed
  }
  return `${brandTrimmed} ${nameTrimmed}`.replace(/\s+/g, " ").trim()
}

function statusMessage(error: unknown) {
  if (!error || typeof error !== "object") return null
  const e = error as Record<string, unknown>
  return typeof e.statusMessage === "string" ? e.statusMessage : null
}

function resetPriceDrafts() {
  priceDrafts.value = Object.fromEntries(items.value.map((i) => [i.product_id, i.sell_price ?? 0])) as Record<string, number>
  priceDirty.value = new Set()
}

function startPriceEditMode() {
  cancelAdjust()
  priceEditMode.value = true
  priceSaveError.value = null
  resetPriceDrafts()
}

function cancelPriceEditMode() {
  priceEditMode.value = false
  priceDrafts.value = {}
  priceDirty.value = new Set()
  priceSaveError.value = null
}

function maxStockDraftValue(row: InventoryRow) {
  return maxStockEditMode.value === "temporary" ? row.max_stock : row.default_max_stock
}

function refreshMaxStockDrafts() {
  for (const row of items.value) {
    if (!maxStockDirty.value.has(row.product_id)) {
      maxStockDrafts.value[row.product_id] = maxStockDraftValue(row)
    }
  }
}

function startMaxStockEditMode(mode: MaxStockEditMode) {
  cancelAdjust()
  cancelPriceEditMode()
  maxStockEditMode.value = mode
  maxStockSaveError.value = null
  maxStockDrafts.value = {}
  maxStockDirty.value = new Set()
  rollbackError.value = null
  refreshMaxStockDrafts()
}

function cancelMaxStockEditMode() {
  maxStockEditMode.value = null
  maxStockDrafts.value = {}
  maxStockDirty.value = new Set()
  maxStockSaveError.value = null
}

function syncMaxStockDraft(productId: string) {
  const row = items.value.find((i) => i.product_id === productId)
  if (!row) return
  const rawValue = maxStockDrafts.value[productId]
  const normalized = typeof rawValue === "number" && Number.isFinite(rawValue) && rawValue > 0
    ? Math.min(2147483647, Math.trunc(rawValue)) || null
    : null
  maxStockDrafts.value[productId] = normalized
  const original = maxStockDraftValue(row)
  if (normalized === original) {
    maxStockDirty.value.delete(productId)
  } else {
    maxStockDirty.value.add(productId)
  }
  maxStockDirty.value = new Set(maxStockDirty.value)
}

async function saveAllMaxStockEdits() {
  if (!maxStockEditMode.value || maxStockBusy.value || maxStockDirty.value.size === 0) return
  if (maxStockDirty.value.size > 200) {
    maxStockSaveError.value = "Maksimal 200 SKU dalam satu penyimpanan. Kurangi jumlah perubahan."
    return
  }
  maxStockSaveLoading.value = true
  maxStockSaveError.value = null
  try {
    const payload = Array.from(maxStockDirty.value).map((pid) => ({
      product_id: pid,
      max_stock: maxStockDrafts.value[pid] ?? null,
    }))
    await $fetch("/api/inventory/max-stock", {
      method: "POST",
      body: { mode: maxStockEditMode.value, items: payload },
    })
    cancelMaxStockEditMode()
    await reloadAfterMaxStockChange()
  } catch (error) {
    maxStockSaveError.value = statusMessage(error) ?? "Gagal simpan max stock"
  } finally {
    maxStockSaveLoading.value = false
  }
}

async function reloadAfterMaxStockChange() {
  await load()
  if (!errorMessage.value && items.value.length === 0 && currentPage.value > 1) {
    await load({ reset: true })
  }
}

async function rollbackMaxStock(row: InventoryRow) {
  if (maxStockBusy.value || row.temporary_max_stock === null) return
  rollbackLoadingId.value = row.product_id
  rollbackError.value = null
  try {
    await $fetch("/api/inventory/max-stock", {
      method: "POST",
      body: { mode: "temporary", items: [{ product_id: row.product_id, max_stock: null }] },
    })
    await reloadAfterMaxStockChange()
  } catch (error) {
    rollbackError.value = { productId: row.product_id, message: statusMessage(error) ?? "Gagal rollback max stock" }
  } finally {
    rollbackLoadingId.value = null
  }
}

function toggleLowStock() {
  lowStockOnly.value = !lowStockOnly.value
  if (lowStockOnly.value) temporaryStockOnly.value = false
  load({ reset: true })
}

function toggleTemporaryStock() {
  temporaryStockOnly.value = !temporaryStockOnly.value
  if (temporaryStockOnly.value) lowStockOnly.value = false
  load({ reset: true })
}

function syncPriceDraft(productId: string) {
  const rawValue = priceDrafts.value[productId] ?? 0
  const normalized = Number.isFinite(rawValue) ? Math.max(0, Math.trunc(rawValue)) : 0
  priceDrafts.value[productId] = normalized
  const original = items.value.find((i) => i.product_id === productId)?.sell_price ?? 0
  if (normalized === original) {
    priceDirty.value.delete(productId)
  } else {
    priceDirty.value.add(productId)
  }
  priceDirty.value = new Set(priceDirty.value)
}

async function saveAllPriceEdits() {
  if (priceDirty.value.size === 0) return
  priceSaveLoading.value = true
  priceSaveError.value = null
  try {
    for (const productId of priceDirty.value) {
      await $fetch(`/api/products/${productId}`, {
        method: "PATCH",
        body: { sell_price: priceDrafts.value[productId] ?? 0 },
      })
    }
    cancelPriceEditMode()
    await load()
  } catch (error) {
    priceSaveError.value = statusMessage(error) ?? "Gagal simpan perubahan harga"
  } finally {
    priceSaveLoading.value = false
  }
}

function resetPaging() {
  pageOffset.value = 0
  currentPage.value = 1
  pageInput.value = 1
  hasMore.value = true
}

async function load(options?: { reset?: boolean }) {
  inventoryRequest?.abort()
  const request = new AbortController()
  inventoryRequest = request
  const reset = options?.reset ?? false
  if (reset) resetPaging()
  isLoading.value = true
  errorMessage.value = null
  try {
    const queryParams: Record<string, unknown> = {
      q: q.value,
      limit: pageLimit.value,
      offset: pageOffset.value,
    }
    if (categoryFilter.value) {
      queryParams.category_filter = categoryFilter.value
    }
    if (lowStockOnly.value) {
      queryParams.low_stock_only = "true"
    }
    if (temporaryStockOnly.value) {
      queryParams.temporary_stock_only = "true"
    }
    const res = await $fetch<{ items: InventoryRow[]; summary: InventorySummary; lowStockCount: number }>("/api/inventory", {
      query: queryParams,
      signal: request.signal,
    })
    if (request.signal.aborted) return
    items.value = res.items
    summary.value = res.summary
    lowStockCount.value = res.lowStockCount ?? 0
    hasMore.value = res.items.length === pageLimit.value
    showBrandPicker.value = false
    brandPickerAllItems.value = []

    if (priceEditMode.value) resetPriceDrafts()
    if (maxStockEditMode.value) refreshMaxStockDrafts()
    if (adjustingId.value && !res.items.some((i) => i.product_id === adjustingId.value)) cancelAdjust()
    activeEditorTooltip.value = null
  } catch (error) {
    if (request.signal.aborted) return
    errorMessage.value = statusMessage(error) ?? "Gagal memuat inventory"
    summary.value = {
      ban_qty: 0,
      sparepart_qty: 0,
      cairan_qty: 0,
      ban_dalam_qty: 0,
      oli_qty: 0,
    }
  } finally {
    if (inventoryRequest === request) {
      inventoryRequest = undefined
      isLoading.value = false
    }
  }
}

async function nextPage() {
  if (isLoading.value || !hasMore.value) return
  pageOffset.value += pageLimit.value
  currentPage.value += 1
  pageInput.value = currentPage.value
  await load()
}

async function prevPage() {
  if (isLoading.value || currentPage.value <= 1) return
  pageOffset.value = Math.max(0, pageOffset.value - pageLimit.value)
  currentPage.value = Math.max(1, currentPage.value - 1)
  pageInput.value = currentPage.value
  await load()
}

async function jumpToPage() {
  if (isLoading.value) return
  const target = Math.max(1, Math.floor(pageInput.value || 1))
  currentPage.value = target
  pageOffset.value = (target - 1) * pageLimit.value
  await load()
}

function submitSearch() {
  if (maxStockBusy.value) return
  searchInput.value?.blur()
  return load({ reset: true })
}

function clearSearch() {
  q.value = ""
  load({ reset: true })
}

function selectCategory(category: CategoryFilter) {
  if (categoryFilter.value === category) {
    categoryFilter.value = null
  } else {
    categoryFilter.value = category
  }
  load({ reset: true })
}

function startAdjust(row: InventoryRow) {
  adjustingId.value = row.product_id
  adjQtyDelta.value = 0
  adjUnitCost.value = row.avg_unit_cost ?? 0
  adjNote.value = ""
  adjError.value = null
}

function cancelAdjust() {
  adjustingId.value = null
  adjQtyDelta.value = 0
  adjUnitCost.value = null
  adjNote.value = ""
  adjError.value = null
}

async function submitAdjust(productId: string) {
  if (adjQtyDelta.value === 0) {
    adjError.value = "Qty Delta tidak boleh 0"
    return
  }
  adjLoading.value = true
  adjError.value = null
  try {
    const body: Record<string, unknown> = {
      product_id: productId,
      qty_delta: adjQtyDelta.value,
    }
    if (adjQtyDelta.value > 0 && adjUnitCost.value && adjUnitCost.value > 0) {
      body.unit_cost = adjUnitCost.value
    }
    if (adjNote.value.trim().length) {
      body.note = adjNote.value.trim()
    }
    await $fetch("/api/inventory/adjust", {
      method: "POST",
      body,
    })
    cancelAdjust()
    await load()
  } catch (error) {
    adjError.value = statusMessage(error) ?? "Gagal adjust stok"
  } finally {
    adjLoading.value = false
  }
}

async function clearAvgCost(productId: string) {
  adjLoading.value = true
  adjError.value = null
  try {
    const body: Record<string, unknown> = {
      product_id: productId,
      qty_delta: 0,
      reset_avg_cost: true,
    }
    if (adjNote.value.trim().length) {
      body.note = adjNote.value.trim()
    }
    await $fetch("/api/inventory/adjust", {
      method: "POST",
      body,
    })
    cancelAdjust()
    await load()
  } catch (error) {
    adjError.value = statusMessage(error) ?? "Gagal mengosongkan avg cost"
  } finally {
    adjLoading.value = false
  }
}

type LowStockExportRow = {
  product_id: string
  sku: string
  name: string
  size: string
  brand: string
  qty_on_hand: number
  max_stock: number
  qty_needed: number
}

function buildLowStockHtml(rows: LowStockExportRow[], storeName: string, brandFilter?: string): string {
  const now = new Date()
  const dateStr = now.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })

  const grouped = new Map<string, LowStockExportRow[]>()
  for (const r of rows) {
    const brand = r.brand || "Lainnya"
    const list = grouped.get(brand)
    if (list) list.push(r)
    else grouped.set(brand, [r])
  }

  let sections = ""
  let grandTotal = 0
  for (const [brand, items] of grouped) {
    let brandTotal = 0
    let tableRows = ""
    items.forEach((r, idx) => {
      const displayName = productDisplayName(r.brand, r.name)
      brandTotal += r.qty_needed
      tableRows += `<tr><td class="c">${idx + 1}</td><td>${displayName} <span class="sub">${r.size}</span></td><td class="r b">${r.qty_needed}</td></tr>`
    })
    grandTotal += brandTotal
    sections += `<div class="bs">
      <div class="bh">${brand}<span class="bc">${items.length} item · sub: <b>${brandTotal}</b></span></div>
      <table><thead><tr><th class="c">#</th><th>Produk</th><th class="r">Order</th></tr></thead><tbody>${tableRows}</tbody></table>
    </div>`
  }

  const brandCount = grouped.size
  const gridCols = brandCount === 1 ? 1 : brandCount === 2 ? 2 : 3
  const singleBrand = brandCount === 1
  const bodyMaxWidth = singleBrand ? "max-width:400px;" : ""

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Restock ${brandFilter ? `- ${brandFilter}` : ""} - ${storeName}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;color:#1d1d1f;padding:14px 16px;${bodyMaxWidth}}
.hdr{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1.5px solid #1d1d1f;padding-bottom:6px;margin-bottom:10px}
.hdr h1{font-size:13px;font-weight:700}
.hdr p{font-size:10px;color:#86868b}
.grid{display:grid;grid-template-columns:repeat(${gridCols},1fr);gap:10px 14px;align-items:start}
.bs{break-inside:avoid}
.bh{font-size:11px;font-weight:700;padding:4px 0 3px;border-bottom:1px solid #1d1d1f;margin-bottom:1px;display:flex;gap:6px;align-items:baseline}
.bc{font-size:9px;font-weight:400;color:#86868b}
table{width:100%;border-collapse:collapse}
th{font-size:9px;font-weight:600;color:#86868b;padding:3px 3px;border-bottom:1px solid #d2d2d7;text-transform:uppercase;letter-spacing:0.03em;text-align:left}
td{padding:2px 3px;border-bottom:1px solid #f0f0f0;font-size:10px;line-height:1.3}
.c{text-align:center;color:#bbb;width:16px;font-size:9px}
.r{text-align:right}
.b{font-weight:700}
.red{color:#e00}
.sub{color:#86868b;font-size:9px}
.foot{margin-top:10px;padding-top:6px;border-top:1.5px solid #1d1d1f;display:flex;justify-content:flex-end;gap:10px;font-size:11px;font-weight:700}
.foot .red{color:#e00}
.actions{margin-top:12px}
.actions button{padding:5px 14px;font-size:11px;font-weight:600;border-radius:6px;cursor:pointer;border:none;background:#1d1d1f;color:#fff}
@media print{.actions{display:none!important}body{padding:8px 10px;max-width:none!important}.grid{gap:8px 12px}}
@media(max-width:700px){.grid{grid-template-columns:repeat(${Math.min(gridCols, 2)},1fr)}}
@media(max-width:420px){.grid{grid-template-columns:1fr}}
</style></head><body>
<div class="hdr">
  <h1>${storeName} — Restock${brandFilter ? ` · ${brandFilter}` : ""}</h1>
  <p>${dateStr}</p>
</div>
<div class="grid">${sections}</div>
<div class="foot"><span>Total Order</span><span class="red">${grandTotal}</span></div>
<div class="actions"><button onclick="window.print()">Print</button></div>
</body></html>`
}

function toggleBrand(brand: string) {
  const next = new Set(selectedBrands.value)
  if (next.has(brand)) next.delete(brand)
  else next.add(brand)
  selectedBrands.value = next
}

async function exportLowStockPdf() {
  exportingPdf.value = true
  showBrandPicker.value = false
  try {
    let rows = brandPickerAllItems.value
    if (rows.length === 0) {
      const params: Record<string, string> = {}
      if (categoryFilter.value) params.category_filter = categoryFilter.value
      const res = await $fetch<{ items: LowStockExportRow[] }>("/api/inventory/low-stock", { query: params })
      rows = res.items
    }
    if (selectedBrands.value.size > 0) {
      rows = rows.filter((r) => selectedBrands.value.has(r.brand || "Lainnya"))
    }
    if (rows.length === 0) {
      errorMessage.value = "Tidak ada item stok rendah untuk diexport"
      return
    }
    const storeName = storeCtx.store.value?.name ?? "Toko"
    const brandLabel =
      selectedBrands.value.size === 1
        ? [...selectedBrands.value][0]
        : selectedBrands.value.size > 1
          ? `${selectedBrands.value.size} Merk`
          : undefined
    const html = buildLowStockHtml(rows, storeName, brandLabel)
    const blob = new Blob([html], { type: "text/html" })
    const blobUrl = URL.createObjectURL(blob)
    const w = window.open(blobUrl, "_blank")
    if (!w) {
      const a = document.createElement("a")
      a.href = blobUrl
      a.target = "_blank"
      a.click()
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
  } catch (error) {
    errorMessage.value = statusMessage(error) ?? "Gagal export stok rendah"
  } finally {
    exportingPdf.value = false
  }
}

async function openBrandPicker() {
  selectedBrands.value = new Set()
  showBrandPicker.value = true
  if (brandPickerAllItems.value.length > 0) return
  brandPickerLoading.value = true
  try {
    const params: Record<string, string> = {}
    if (categoryFilter.value) params.category_filter = categoryFilter.value
    const res = await $fetch<{ items: LowStockExportRow[] }>("/api/inventory/low-stock", { query: params })
    brandPickerAllItems.value = res.items
  } catch {
    brandPickerAllItems.value = []
  } finally {
    brandPickerLoading.value = false
  }
}

const brandPickerOptions = computed(() => {
  const map = new Map<string, number>()
  for (const r of brandPickerAllItems.value) {
    const b = r.brand || "Lainnya"
    map.set(b, (map.get(b) ?? 0) + 1)
  }
  return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([brand, count]) => ({ brand, count }))
})

const tableColspan = computed(() => (me.user.value?.role === "ADMIN" ? 7 : 5))

onMounted(async () => {
  await load({ reset: true })
})
</script>

<template>
  <div class="page">
    <section class="mb-card inventoryToolbar">
      <div class="inventoryToolbarTop">
        <form class="inventorySearch" role="search" @submit.prevent="submitSearch">
          <label class="toolbarLabel" for="inventory-search">Cari produk</label>
          <div class="searchControls">
            <input id="inventory-search" ref="searchInput" v-model="q" class="mb-input" enterkeyhint="search" placeholder="SKU / brand / nama..." :disabled="maxStockBusy" />
            <button class="mb-btnPrimary" type="submit" :disabled="maxStockBusy">
              <MbIcon class="actionIcon" name="search" aria-hidden="true" />
              Search
            </button>
            <button v-if="q.trim().length" class="mb-btn" type="button" :disabled="isLoading || maxStockBusy" @click="clearSearch">Clear</button>
          </div>
        </form>
        <div class="inventoryFilters" role="group" aria-label="Filter stok">
          <span class="toolbarLabel">Filter stok</span>
          <div class="toolbarButtons">
            <button
              class="mb-btnPrimary mb-btnWarning inventoryFilterButton"
              type="button"
              :disabled="isLoading || maxStockBusy"
              :aria-pressed="lowStockOnly"
              :title="lowStockOnly ? 'Klik lagi untuk menampilkan semua stok' : 'Tampilkan SKU stok rendah'"
              @click="toggleLowStock"
            >
              <MbIcon class="actionIcon" :name="lowStockOnly ? 'check' : 'alert'" aria-hidden="true" />
              Stok Rendah <span class="filterCount">{{ lowStockCount }}</span>
            </button>
            <button
              v-if="me.user.value?.role === 'ADMIN'"
              class="mb-btnPrimary mb-btnInfo inventoryFilterButton"
              type="button"
              :disabled="isLoading || maxStockBusy"
              :aria-pressed="temporaryStockOnly"
              :title="temporaryStockOnly ? 'Klik lagi untuk menampilkan semua stok' : 'Tampilkan SKU dengan target sementara'"
              @click="toggleTemporaryStock"
            >
              <MbIcon class="actionIcon" :name="temporaryStockOnly ? 'check' : 'clock'" aria-hidden="true" />
              Stok Sementara
            </button>
          </div>
        </div>
      </div>
      <div v-if="me.user.value?.role === 'ADMIN'" class="inventoryEditGroup" role="group" aria-label="Pengaturan stok dan harga">
        <span class="toolbarLabel">Pengaturan</span>
        <div class="toolbarButtons editControls">
          <button
            class="mb-btn"
            :class="{ 'mb-btnInfo': maxStockEditMode === 'default' }"
            type="button"
            :aria-pressed="maxStockEditMode === 'default'"
            :disabled="isLoading || maxStockBusy || maxStockEditMode === 'temporary' || priceEditMode || adjLoading"
            title="Atur max stock default"
            @click="maxStockEditMode === 'default' ? cancelMaxStockEditMode() : startMaxStockEditMode('default')"
          >
            <MbIcon class="actionIcon" :name="maxStockEditMode === 'default' ? 'rollback' : 'settings'" aria-hidden="true" />
            {{ maxStockEditMode === 'default' ? "Batal Max Stock" : "Set Max Stock Default" }}
          </button>
          <button
            class="mb-btn mb-btnInfo"
            type="button"
            :aria-pressed="maxStockEditMode === 'temporary'"
            :disabled="isLoading || maxStockBusy || maxStockEditMode === 'default' || priceEditMode || adjLoading"
            title="Atur max stock sementara selama event"
            @click="maxStockEditMode === 'temporary' ? cancelMaxStockEditMode() : startMaxStockEditMode('temporary')"
          >
            <MbIcon class="actionIcon" :name="maxStockEditMode === 'temporary' ? 'rollback' : 'clock'" aria-hidden="true" />
            {{ maxStockEditMode === 'temporary' ? "Batal Sementara" : "Set Sementara" }}
          </button>
          <button
            class="mb-btn"
            :class="{ 'mb-btnInfo': priceEditMode }"
            type="button"
            :aria-pressed="priceEditMode"
            :disabled="isLoading || maxStockBusy || !!maxStockEditMode || priceSaveLoading"
            @click="priceEditMode ? cancelPriceEditMode() : startPriceEditMode()"
          >
            <MbIcon class="actionIcon" :name="priceEditMode ? 'rollback' : 'edit'" aria-hidden="true" />
            {{ priceEditMode ? "Batal Edit Harga" : "Edit Harga" }}
          </button>
          <button
            v-if="maxStockEditMode"
            class="mb-btnPrimary inventorySave"
            type="button"
            :disabled="isLoading || maxStockBusy || maxStockDirty.size === 0"
            @click="saveAllMaxStockEdits"
          >
            <MbIcon class="actionIcon" name="check" aria-hidden="true" />
            {{ maxStockSaveLoading ? "Saving..." : `Save ${maxStockDirty.size} ${maxStockEditMode === 'temporary' ? 'Sementara' : 'Default'}` }}
          </button>
          <button
            v-if="priceEditMode"
            class="mb-btnPrimary inventorySave"
            type="button"
            :disabled="priceSaveLoading || priceDirty.size === 0"
            @click="saveAllPriceEdits"
          >
            <MbIcon class="actionIcon" name="check" aria-hidden="true" />
            {{ priceSaveLoading ? "Saving..." : `Save ${priceDirty.size} Perubahan` }}
          </button>
        </div>
      </div>
      <p v-if="maxStockEditMode === 'default'" class="hint">Ubah target max stock tetap di kolom Max Stock Default.</p>
      <p v-if="maxStockEditMode === 'temporary'" class="hint">Isi target max stock selama event di kolom Max Stock, lalu Save. Kosongkan target sementara untuk kembali ke default.</p>
      <p v-if="priceEditMode && priceSaveError" class="error">{{ priceSaveError }}</p>
      <p v-if="maxStockEditMode && maxStockSaveError" class="error">{{ maxStockSaveError }}</p>
    </section>

    <section class="mb-card inventorySummaryCard">
      <div class="summaryGrid">
        <button 
          type="button" 
          :class="['summaryItem', { active: categoryFilter === 'BAN' }]"
          :aria-pressed="categoryFilter === 'BAN'"
          :disabled="isLoading || maxStockBusy"
          @click="selectCategory('BAN')"
        >
          <div class="summaryLabel">Total Qty Ban</div>
          <div class="summaryValue">{{ formatNumber(summary.ban_qty) }}</div>
        </button>
        <button 
          type="button" 
          :class="['summaryItem', { active: categoryFilter === 'SPAREPART' }]"
          :aria-pressed="categoryFilter === 'SPAREPART'"
          :disabled="isLoading || maxStockBusy"
          @click="selectCategory('SPAREPART')"
        >
          <div class="summaryLabel">Total Qty Sparepart</div>
          <div class="summaryValue">{{ formatNumber(summary.sparepart_qty) }}</div>
        </button>
        <button 
          type="button" 
          :class="['summaryItem', { active: categoryFilter === 'CAIRAN' }]"
          :aria-pressed="categoryFilter === 'CAIRAN'"
          :disabled="isLoading || maxStockBusy"
          @click="selectCategory('CAIRAN')"
        >
          <div class="summaryLabel">Total Qty Cairan</div>
          <div class="summaryValue">{{ formatNumber(summary.cairan_qty) }}</div>
        </button>
        <button 
          type="button" 
          :class="['summaryItem', { active: categoryFilter === 'BAN_DALAM' }]"
          :aria-pressed="categoryFilter === 'BAN_DALAM'"
          :disabled="isLoading || maxStockBusy"
          @click="selectCategory('BAN_DALAM')"
        >
          <div class="summaryLabel">Total Qty Ban Dalam</div>
          <div class="summaryValue">{{ formatNumber(summary.ban_dalam_qty) }}</div>
        </button>
        <button 
          type="button" 
          :class="['summaryItem', { active: categoryFilter === 'OLI' }]"
          :aria-pressed="categoryFilter === 'OLI'"
          :disabled="isLoading || maxStockBusy"
          @click="selectCategory('OLI')"
        >
          <div class="summaryLabel">Total Qty Oli</div>
          <div class="summaryValue">{{ formatNumber(summary.oli_qty) }}</div>
        </button>
      </div>
    </section>

    <section class="mb-card inventoryTableCard" :aria-busy="isLoading">
      <div v-if="isLoading" role="status">Memuat stok...</div>
      <div v-if="items.length" class="tableWrap">
        <table class="table" role="table" aria-label="Daftar inventory">
          <colgroup>
            <col class="inventorySkuCol" />
            <col class="inventoryNameCol" />
            <col class="inventoryQtyCol" />
            <col class="inventoryMaxCol" />
            <col v-if="me.user.value?.role === 'ADMIN'" class="inventoryDefaultCol" />
            <col class="inventoryPriceCol" />
            <col v-if="me.user.value?.role === 'ADMIN'" class="inventoryActionCol" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">SKU</th>
              <th scope="col">Nama</th>
              <th scope="col" class="numericCell">Qty</th>
              <th scope="col" class="numericCell">Max Stock</th>
              <th v-if="me.user.value?.role === 'ADMIN'" scope="col" class="numericCell" title="Target tetap yang digunakan kembali setelah rollback.">Max Stock Default</th>
              <th scope="col" class="numericCell">Harga Jual</th>
              <th v-if="me.user.value?.role === 'ADMIN'" scope="col" class="numericCell actionHeader">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="i in items" :key="i.product_id">
              <tr class="inventoryProductRow" role="row">
                <td class="mono inventorySkuCell" role="cell">{{ i.sku }}</td>
                <td class="inventoryNameCell" role="cell">
                  <div class="strong">{{ productDisplayName(i.brand, i.name) }}</div>
                  <div class="muted">{{ i.size }}</div>
                </td>
                <td class="numericCell" data-label="Qty" role="cell">
                  {{ i.qty_on_hand }}
                  <div v-if="me.user.value?.role === 'ADMIN' && i.last_adj_at" class="lastEditHint">
                    <button
                      type="button"
                      class="editHintBtn"
                      :aria-expanded="activeEditorTooltip?.productId === i.product_id && activeEditorTooltip?.type === 'adj'"
                      @click="toggleEditorTooltip(i.product_id, 'adj')"
                    >
                      {{ i.last_adj_qty_delta !== null && i.last_adj_qty_delta > 0 ? '+' : '' }}{{ i.last_adj_qty_delta }} qty
                      • {{ formatDate(i.last_adj_at) }}
                    </button>
                  </div>
                </td>
                <td class="numericCell maxStockCell" data-label="Max Stock" role="cell">
                  <template v-if="maxStockEditMode === 'temporary'">
                    <input
                      v-model.number="maxStockDrafts[i.product_id]"
                      class="mb-input maxStockInput"
                      :aria-label="`Max stock sementara ${i.sku}`"
                      :disabled="maxStockBusy || isLoading"
                      type="number"
                      min="0"
                      max="2147483647"
                      step="1"
                      placeholder="—"
                      @input="syncMaxStockDraft(i.product_id)"
                    />
                  </template>
                  <template v-else>
                    <span v-if="i.max_stock !== null" :class="{ lowStockBadge: i.qty_on_hand < i.max_stock }">
                      {{ i.qty_on_hand }}/{{ i.max_stock }}
                      <span v-if="i.qty_on_hand < i.max_stock" class="qtyNeeded">
                        (-{{ i.max_stock - i.qty_on_hand }})
                      </span>
                    </span>
                    <span v-else class="muted">—</span>
                  </template>
                  <div v-if="i.temporary_max_stock !== null" class="temporaryStockHint">Sementara</div>
                </td>
                <td v-if="me.user.value?.role === 'ADMIN'" class="numericCell maxStockCell" data-label="Max Stock Default" role="cell">
                  <input
                    v-if="maxStockEditMode === 'default'"
                    v-model.number="maxStockDrafts[i.product_id]"
                    class="mb-input maxStockInput"
                    :aria-label="`Max stock default ${i.sku}`"
                    :disabled="maxStockBusy || isLoading"
                    type="number"
                    min="0"
                    max="2147483647"
                    step="1"
                    placeholder="—"
                    @input="syncMaxStockDraft(i.product_id)"
                  />
                  <template v-else>
                    <div class="defaultStockValue">
                      <span>{{ i.default_max_stock ?? '—' }}</span>
                      <button
                        v-if="i.temporary_max_stock !== null"
                        class="mb-btn mb-btnInfo rollbackBtn"
                        type="button"
                        :aria-label="`Rollback max stock ${i.sku} ke default`"
                        :disabled="isLoading || maxStockBusy || !!maxStockEditMode || priceEditMode || adjLoading"
                        @click="rollbackMaxStock(i)"
                      >
                        <MbIcon class="actionIcon" name="rollback" aria-hidden="true" />
                        {{ rollbackLoadingId === i.product_id ? 'Saving...' : 'Rollback' }}
                      </button>
                    </div>
                    <div v-if="rollbackError?.productId === i.product_id" class="errorInline rollbackError">{{ rollbackError.message }}</div>
                  </template>
                </td>
                <td class="numericCell" data-label="Harga Jual" role="cell">
                  <template v-if="priceEditMode">
                    <input
                      v-model.number="priceDrafts[i.product_id]"
                      class="mb-input priceInput"
                      type="number"
                      min="0"
                      step="1"
                      @input="syncPriceDraft(i.product_id)"
                    />
                  </template>
                  <template v-else>
                    Rp {{ rupiah(i.sell_price ?? 0) }}
                    <div v-if="me.user.value?.role === 'ADMIN' && i.price_updated_at" class="lastEditHint">
                      <button type="button" class="editHintBtn" @click="toggleEditorTooltip(i.product_id, 'price')">
                        {{ formatDate(i.price_updated_at) }}
                      </button>
                      <span v-if="activeEditorTooltip?.productId === i.product_id && activeEditorTooltip?.type === 'price'" class="editorTooltipText">
                        {{ maskEmail(i.price_updated_by) }}
                      </span>
                    </div>
                  </template>
                </td>
                <td v-if="me.user.value?.role === 'ADMIN'" class="numericCell inventoryActionCell" role="cell">
                  <button
                    class="mb-btn"
                    type="button"
                    :disabled="priceEditMode || !!maxStockEditMode || maxStockBusy"
                    :class="{ 'mb-btnInfo': adjustingId === i.product_id }"
                    :aria-pressed="adjustingId === i.product_id"
                    @click="adjustingId === i.product_id ? cancelAdjust() : startAdjust(i)"
                  >
                    <MbIcon class="actionIcon" :name="adjustingId === i.product_id ? 'rollback' : 'edit'" aria-hidden="true" />
                    {{ adjustingId === i.product_id ? 'Cancel' : 'Adjust' }}
                  </button>
                </td>
              </tr>
              <Transition name="adjInline" appear>
                <tr
                  v-if="activeEditorTooltip?.productId === i.product_id && activeEditorTooltip?.type === 'adj'"
                  class="adjustmentHistoryRow"
                >
                  <td :colspan="tableColspan" class="adjustmentHistoryCell">
                    <div class="adjustmentHistory">
                      <div class="adjustmentHistoryHeader">
                        <div>
                          <div class="adjustmentHistoryTitle">2 riwayat stok terakhir</div>
                          <div class="adjustmentHistoryProduct">
                            {{ productDisplayName(i.brand, i.name) }} <span>{{ i.size }}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          class="adjustmentHistoryClose"
                          aria-label="Tutup riwayat stok"
                          @click="toggleEditorTooltip(i.product_id, 'adj')"
                        >
                          ×
                        </button>
                      </div>
                      <div class="adjustmentHistoryList">
                        <div
                          v-for="entry in i.adjustment_history"
                          :key="entry.id"
                          class="adjustmentHistoryItem"
                        >
                          <div class="adjustmentHistoryMain">
                            <strong :class="entry.qty_delta > 0 ? 'qtyPositive' : 'qtyNegative'">
                              {{ entry.qty_delta > 0 ? '+' : '' }}{{ entry.qty_delta }} qty
                            </strong>
                            <span>{{ formatDate(entry.txn_at) }}</span>
                          </div>
                          <div class="adjustmentHistoryMeta">{{ maskEmail(entry.created_by) }}</div>
                          <div v-if="entry.note" class="adjustmentHistoryNote">{{ entry.note }}</div>
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              </Transition>
              <Transition name="adjInline" appear>
                <tr v-if="me.user.value?.role === 'ADMIN' && adjustingId === i.product_id && !priceEditMode">
                  <td :colspan="tableColspan" class="adjRowCell">
                    <div class="adjPanel">
                      <div class="adjPanelHeader">
                        <div class="adjPanelTitle">
                          Adjust Stok — <span class="adjPanelProduct">{{ productDisplayName(i.brand, i.name) }}</span>
                          <span class="adjPanelSize">{{ i.size }}</span>
                          <span>Modal (Avg) <strong>{{ i.avg_unit_cost > 0 ? `Rp ${rupiah(i.avg_unit_cost)}` : '—' }}</strong></span>
                          <span class="adjPanelQty">Stok saat ini: <strong>{{ i.qty_on_hand }}</strong></span>
                        </div>
                      </div>
                      <div class="adjRow">
                        <label class="field smallField">
                          <span>Qty Delta</span>
                          <input v-model.number="adjQtyDelta" class="mb-input" type="number" step="1" placeholder="+10 atau -5" />
                        </label>
                        <label class="field smallField">
                          <span title="Hanya berpengaruh saat tambah stok (Qty Delta positif)">Harga Beli (Rp)</span>
                          <input v-model.number="adjUnitCost" class="mb-input" type="number" min="0" step="1" />
                        </label>
                        <label class="field noteField">
                          <span>Note</span>
                          <input v-model="adjNote" class="mb-input" placeholder="Optional" />
                        </label>
                        <div class="adjPanelActions">
                          <button class="mb-btnPrimary" type="button" :disabled="adjLoading" @click="submitAdjust(i.product_id)">
                            {{ adjLoading ? "Saving..." : "Save" }}
                          </button>
                          <button class="mb-btn mb-btnWarning" type="button" :disabled="adjLoading" @click="clearAvgCost(i.product_id)">
                            Kosongkan Avg Cost
                          </button>
                          <button class="mb-btn" type="button" :disabled="adjLoading" @click="cancelAdjust">Cancel</button>
                          <span v-if="adjError" class="errorInline">{{ adjError }}</span>
                        </div>
                      </div>
                      <div class="hint">
                        <strong>Harga Modal (Avg Cost):</strong> Saat tambah stok (+), modal dihitung ulang. Saat kurang stok (-), modal tetap.
                      </div>
                    </div>
                  </td>
                </tr>
              </Transition>
            </template>
          </tbody>
        </table>
      </div>

      <div v-if="!isLoading && !items.length" class="empty">{{ temporaryStockOnly ? 'Tidak ada SKU dengan max stock sementara.' : 'Tidak ada data.' }}</div>
      <p v-if="errorMessage" class="error">{{ errorMessage }}</p>

      <div class="paginationBar">
        <div class="pager">
          <button class="mb-btn" :disabled="isLoading || maxStockBusy || currentPage <= 1" @click="prevPage">Prev</button>
          <button class="mb-btn" :disabled="isLoading || maxStockBusy || !hasMore" @click="nextPage">Next</button>
        </div>
        <div class="pageInput">
          <span>Page</span>
          <input v-model.number="pageInput" class="mb-input" type="number" min="1" step="1" :disabled="maxStockBusy" @keydown.enter.prevent="jumpToPage" />
          <button class="mb-btn" :disabled="isLoading || maxStockBusy || pageInput === currentPage" @click="jumpToPage">Go</button>
        </div>
        <button
          v-if="lowStockCount > 0"
          class="mb-btnPrimary"
          type="button"
          :disabled="exportingPdf || maxStockBusy || isLoading"
          @click="openBrandPicker"
        >
          {{ exportingPdf ? "Exporting..." : `Export Stok Rendah (${lowStockCount})` }}
        </button>
      </div>

      <div v-if="showBrandPicker" class="brandPicker">
        <div class="brandPickerHeader">
          <span class="brandPickerTitle">Pilih Merk</span>
          <button class="mb-btn brandPickerClose" type="button" @click="showBrandPicker = false">✕</button>
        </div>
        <div v-if="brandPickerLoading" class="brandPickerLoading">Memuat...</div>
        <template v-else>
          <div class="brandPickerList">
            <button
              :class="selectedBrands.size === 0 ? 'mb-btnPrimary' : 'mb-btn'"
              class="brandPickerBtn"
              type="button"
              @click="selectedBrands = new Set()"
            >
              Semua Merk
            </button>
            <button
              v-for="opt in brandPickerOptions"
              :key="opt.brand"
              :class="selectedBrands.has(opt.brand) ? 'mb-btnPrimary' : 'mb-btn'"
              class="brandPickerBtn"
              type="button"
              @click="toggleBrand(opt.brand)"
            >
              {{ opt.brand }} <span class="brandPickerCount">({{ opt.count }})</span>
            </button>
          </div>
          <div class="brandPickerActions">
            <button class="mb-btnPrimary brandPickerExport" type="button" :disabled="exportingPdf" @click="exportLowStockPdf()">
              {{ exportingPdf ? 'Memuat...' : selectedBrands.size === 0 ? 'Export Semua Merk' : `Export ${selectedBrands.size} Merk Terpilih` }}
            </button>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.page {
  display: grid;
  gap: 16px;
  min-width: 0;
}
.inventoryToolbarTop {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  flex-wrap: wrap;
}
.inventorySearch {
  flex: 1 1 300px;
  min-width: 0;
}
.inventoryFilters {
  flex: 0 1 auto;
  min-width: 0;
}
.toolbarLabel {
  display: block;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 650;
  color: var(--mb-muted);
}
.searchControls,
.toolbarButtons {
  display: flex;
  align-items: center;
  gap: 8px;
}
.searchControls .mb-input {
  flex: 1;
  min-width: 0;
}
.toolbarButtons {
  flex-wrap: wrap;
}
.inventoryToolbar :is(.mb-btn, .mb-btnPrimary) {
  height: 40px;
  white-space: nowrap;
}
.actionIcon {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
}
.filterCount {
  min-width: 24px;
  padding: 2px 6px;
  border-radius: 6px;
  background: color-mix(in srgb, currentColor 13%, transparent);
  font-size: 11px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.inventoryFilterButton {
  transition: border-color 140ms ease, box-shadow 140ms ease, opacity 140ms ease, transform 140ms ease;
}
.inventoryFilterButton.mb-btnWarning[aria-pressed="false"] {
  --mb-control-fill: linear-gradient(
    180deg,
    color-mix(in srgb, var(--mb-button-warning-fill) 90%, white),
    color-mix(in srgb, var(--mb-button-warning-fill) 85%, black)
  );
  box-shadow: var(--mb-button-shadow);
}
.inventoryFilterButton.mb-btnInfo[aria-pressed="false"] {
  --mb-control-fill: linear-gradient(
    180deg,
    color-mix(in srgb, var(--mb-button-info-fill) 90%, white),
    color-mix(in srgb, var(--mb-button-info-fill) 85%, black)
  );
  box-shadow: var(--mb-button-shadow);
}
.inventoryFilterButton[aria-pressed="true"] {
  box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.28);
  transform: translateY(1px);
}
.inventoryFilterButton[aria-pressed="true"]:disabled {
  opacity: 1;
}
.inventoryEditGroup {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--mb-border2);
}
.inventoryEditGroup .toolbarLabel {
  margin-bottom: 0;
}
.editControls {
  flex: 1 1 420px;
  min-width: 0;
}
.inventorySave {
  margin-left: auto;
}
.field {
  display: grid;
  gap: 6px;
  font-size: 12px;
  flex: 1;
  min-width: 240px;
}
.adjRow {
  display: flex;
  gap: 10px;
  align-items: end;
  flex-wrap: wrap;
  padding: 10px 0 4px;
}
.adjPanel {
  margin-top: 0;
  padding: 12px 14px;
  border: 1px solid var(--mb-button-info-border);
  border-radius: 12px;
  background: var(--mb-surface2);
}
.adjRowCell {
  padding: 8px !important;
  background: var(--mb-surface);
}
.adjInline-enter-active,
.adjInline-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
  will-change: opacity, transform;
}
.adjInline-enter-from,
.adjInline-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.adjPanelHeader {
  margin-bottom: 4px;
}
.adjPanelTitle {
  font-size: 12px;
  color: var(--mb-muted);
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
}
.adjPanelProduct {
  font-weight: 700;
  color: var(--mb-text);
  font-size: 13px;
}
.adjPanelSize {
  font-size: 11px;
  color: var(--mb-muted);
}
.adjPanelQty {
  font-size: 11px;
  color: var(--mb-muted);
  margin-left: auto;
}
.adjPanelActions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.smallField {
  min-width: 160px;
  flex: 0 1 200px;
}
.noteField {
  min-width: 220px;
  flex: 1 1 260px;
}
.priceInput {
  width: min(140px, 100%);
  margin-left: auto;
  text-align: right;
}
.hint {
  margin-top: 6px;
  font-size: 12px;
  color: var(--mb-muted);
}
.lastEditHint {
  position: relative;
  margin-top: 3px;
  font-size: 11px;
  color: var(--mb-positive-ink);
  font-weight: 400;
  font-style: italic;
  white-space: normal;
  overflow-wrap: anywhere;
}
.editHintBtn {
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font: inherit;
  max-width: 100%;
  text-align: inherit;
  overflow-wrap: anywhere;
  cursor: pointer;
  text-decoration: underline dotted;
  text-underline-offset: 2px;
}
.editorTooltipText {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  font-style: normal;
  font-weight: 600;
  color: var(--mb-muted);
  letter-spacing: 0.02em;
}
.adjustmentHistory {
  display: grid;
  gap: 10px;
  padding: 11px 13px;
  border: 1px solid var(--mb-border2);
  border-radius: 10px;
  background: var(--mb-surface2);
  color: var(--mb-text);
  font-style: normal;
  text-align: left;
  white-space: normal;
}
.adjustmentHistoryRow td {
  border-bottom-color: var(--mb-table-border);
}
.adjustmentHistoryCell {
  padding: 7px 8px 9px !important;
  background: var(--mb-surface);
}
.adjustmentHistoryHeader {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.adjustmentHistoryTitle {
  font-size: 10px;
  font-weight: 700;
  color: var(--mb-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.adjustmentHistoryProduct {
  margin-top: 3px;
  font-size: 12px;
  font-weight: 700;
}
.adjustmentHistoryProduct span {
  margin-left: 4px;
  font-size: 10px;
  font-weight: 400;
  color: var(--mb-muted);
}
.adjustmentHistoryClose {
  width: 25px;
  height: 25px;
  padding: 0;
  border: 1px solid var(--mb-border2);
  border-radius: 7px;
  background: var(--mb-surface2);
  color: var(--mb-muted);
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
}
.adjustmentHistoryList {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.adjustmentHistoryItem {
  display: grid;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--mb-border2);
  border-radius: 8px;
  background: var(--mb-surface2);
}
.adjustmentHistoryMain {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: 10px;
  color: var(--mb-muted);
}
.adjustmentHistoryMain strong {
  font-size: 11px;
}
.qtyPositive {
  color: var(--mb-positive-ink);
}
.qtyNegative {
  color: var(--mb-danger);
}
.adjustmentHistoryMeta {
  font-size: 10px;
  font-weight: 600;
  color: var(--mb-muted);
}
.adjustmentHistoryNote {
  font-size: 10px;
  font-weight: 400;
  color: var(--mb-text);
  overflow-wrap: anywhere;
}
.tableWrap {
  container: inventory-table / inline-size;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
}
.paginationBar {
  margin-top: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pager {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.pageInput {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--mb-muted);
}
.pageInput .mb-input {
  width: 90px;
}
.table {
  width: 100%;
  min-width: 900px;
  border-collapse: collapse;
  font-size: 13px;
  table-layout: fixed;
}
.inventorySkuCol {
  width: 20%;
}
.inventoryNameCol {
  width: auto;
}
.inventoryQtyCol {
  width: 15%;
}
.inventoryMaxCol {
  width: 10%;
}
.inventoryDefaultCol {
  width: 14%;
}
.inventoryPriceCol {
  width: 13%;
}
.inventoryActionCol {
  width: 100px;
}
th,
td {
  padding: 10px 8px;
  border-bottom: 1px solid var(--mb-table-border);
  min-width: 0;
  overflow-wrap: anywhere;
}
th {
  text-align: left;
  color: var(--mb-muted);
  background: var(--mb-surface2);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.3;
}
th:first-child {
  border-top-left-radius: 8px;
}
th:last-child {
  border-top-right-radius: 8px;
}
.numericCell {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.actionHeader {
  text-align: center;
}
.inventoryActionCell .mb-btn {
  max-width: 100%;
  padding-inline: 9px;
  white-space: nowrap;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 12px;
}
.strong {
  font-weight: 650;
}
.muted {
  margin-top: 4px;
  font-size: 12px;
  color: var(--mb-muted);
}
.empty {
  margin-top: 12px;
  border-radius: 12px;
  border: 1px dashed var(--mb-border2);
  padding: 14px;
  font-size: 13px;
  color: var(--mb-muted);
}
.error {
  margin: 12px 0 0;
  color: var(--mb-danger);
  font-size: 12px;
}
.errorInline {
  font-size: 12px;
  color: var(--mb-danger);
}
.lowStockBadge {
  color: var(--mb-danger);
  font-weight: 700;
}
.qtyNeeded {
  font-size: 11px;
  font-weight: 600;
}
.maxStockCell {
  overflow-wrap: anywhere;
}
.maxStockInput {
  width: min(90px, 100%);
  margin-left: auto;
  text-align: right;
}
.temporaryStockHint {
  margin-top: 3px;
  color: var(--mb-button-info-ink);
  font-size: 11px;
  font-weight: 600;
}
.defaultStockValue {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 4px 8px;
}
.rollbackBtn {
  height: 32px;
  padding: 0 9px;
  font-size: 11px;
  font-weight: 600;
  max-width: 100%;
}
.rollbackBtn .actionIcon {
  width: 14px;
  height: 14px;
}
.rollbackError {
  margin-top: 4px;
  max-width: 150px;
  white-space: normal;
}
.inventorySummaryCard {
  container: inventory-summary / inline-size;
}
.summaryGrid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.summaryItem {
  border: 1px solid var(--mb-border2);
  border-radius: 12px;
  padding: 12px;
  background: linear-gradient(180deg, var(--mb-surface), var(--mb-surface2));
  color: var(--mb-text);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  width: 100%;
  transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
}
.summaryItem:focus-visible {
  outline: 2px solid var(--mb-button-focus);
  outline-offset: 3px;
}
.summaryItem:disabled {
  cursor: not-allowed;
}
.summaryItem.active {
  border-color: var(--mb-nav-selected-border);
  background: var(--mb-nav-selected-fill);
  color: var(--mb-nav-selected-ink);
  box-shadow: var(--mb-button-shadow);
  font-weight: 700;
}
.summaryItem.active .summaryLabel {
  color: var(--mb-nav-selected-ink);
}
.summaryLabel {
  font-size: 12px;
  color: var(--mb-muted);
}
.summaryValue {
  margin-top: 6px;
  font-size: 24px;
  line-height: 1.1;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

@container inventory-summary (max-width: 620px) {
  .summaryGrid {
    gap: 8px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .summaryItem {
    padding: 10px;
  }

  .summaryItem:last-child {
    grid-column: 1 / -1;
  }

  .summaryValue {
    font-size: 20px;
  }
}

.brandPicker {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--mb-border2);
  border-radius: 12px;
  background: var(--mb-surface2);
}
.brandPickerHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.brandPickerTitle {
  font-size: 12px;
  font-weight: 700;
  color: var(--mb-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.brandPickerClose {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}
.brandPickerLoading {
  font-size: 12px;
  color: var(--mb-muted);
  padding: 4px 0;
}
.brandPickerList {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.brandPickerBtn {
  font-size: 12px;
  height: 32px;
  padding: 0 12px;
}
.brandPickerCount {
  opacity: 0.65;
  font-weight: 400;
  font-size: 11px;
}
.brandPickerActions {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--mb-border2);
}
.brandPickerExport {
  width: 100%;
  height: 36px;
  font-size: 13px;
}

@container inventory-table (max-width: 760px) {
  .inventorySkuCol,
  .table thead th:first-child,
  .inventorySkuCell {
    display: none;
  }

  .table {
    width: 100cqw;
    min-width: 760px;
  }

  .inventoryNameCol {
    width: min(57cqw, 220px);
  }

  .inventoryQtyCol {
    width: min(34cqw, 135px);
  }

  .inventoryPriceCol {
    width: auto;
  }

  .adjustmentHistoryList {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 900px) {
  .inventoryToolbarTop {
    gap: 12px;
  }

  .inventorySearch,
  .inventoryFilters {
    flex: 1 1 100%;
  }

  .inventoryEditGroup {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .editControls {
    flex: auto;
  }

  .inventoryToolbar .toolbarButtons > button {
    flex: 1 1 auto;
    min-width: 0;
    white-space: normal;
    height: auto;
    min-height: 40px;
    padding-block: 9px;
  }

  .inventorySave {
    margin-left: 0;
    flex-basis: 100% !important;
  }

  .field {
    min-width: 100%;
  }

  .paginationBar {
    align-items: stretch;
  }

  .pager,
  .pageInput {
    width: 100%;
    justify-content: space-between;
  }

  .pageInput .mb-input {
    width: 76px;
  }
}

@media (max-width: 480px) {
  .searchControls {
    flex-wrap: wrap;
  }

  .searchControls .mb-input {
    flex-basis: 100%;
  }

  .searchControls > button {
    flex: 1 1 auto;
  }

  .paginationBar > .mb-btnPrimary {
    width: 100%;
  }
}
</style>
