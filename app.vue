<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { useRuntimeConfig, useSeoMeta } from "#imports"
import { INDEX_ROBOTS, NOINDEX_ROBOTS } from "~/utils/public-seo"
const route = useRoute()
const config = useRuntimeConfig()
useSeoMeta({ robots: () => config.public.siteIndexable && route.meta.layout === "public" ? INDEX_ROBOTS : NOINDEX_ROBOTS })
const nativeTransitions = ref(false)
const isMobileShell = ref(false)

onMounted(() => {
  nativeTransitions.value = typeof document.startViewTransition === "function"
  const media = window.matchMedia("(max-width: 900px)")
  const sync = () => { isMobileShell.value = media.matches }
  sync()
  media.addEventListener("change", sync)
})
const pageTransition = computed(() => {
  const layout = String(route.meta.layout ?? "default")
  if (layout === "default" && isMobileShell.value) return { name: "erp-mobile" }
  return ["public", "default"].includes(layout) && nativeTransitions.value && route.meta.viewTransition !== false
    ? false
    : route.meta.pageTransition ?? { name: layout === "default" ? "erp-page" : "page", mode: "out-in" as const }
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage :transition="pageTransition" />
  </NuxtLayout>
</template>
