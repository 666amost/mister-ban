<script setup lang="ts">
type IconName =
  | "home"
  | "sales"
  | "inventory"
  | "products"
  | "suppliers"
  | "reports"
  | "settings"
  | "users"
  | "theme"
  | "import"
  | "search"
  | "alert"
  | "clock"
  | "edit"
  | "rollback"
  | "check"

defineProps<{ name: IconName; active?: boolean }>()
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <template v-if="name === 'home'">
      <template v-if="active">
        <path fill-rule="evenodd" clip-rule="evenodd" fill="currentColor" stroke="none" d="M12 3L3 11V22H21V11L12 3Z M9 12H15V22H9Z" />
        <path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M9 12L14 22" />
      </template>
      <template v-else>
        <path d="M3 11l9-8 9 8" />
        <path d="M9 22V12h6v10" />
      </template>
    </template>

    <template v-else-if="name === 'sales'">
      <template v-if="active">
        <path fill="currentColor" stroke="none" d="M6 2h12v20l-2-1-2 1-2-1-2 1-2-1-2 1z" />
        <path stroke="none" fill="none" d="" />
      </template>
      <template v-else>
        <path d="M6 2h12v20l-2-1-2 1-2-1-2 1-2-1-2 1z" />
        <path d="M9 6h6" />
        <path d="M9 10h6" />
        <path d="M9 14h4" />
      </template>
    </template>

    <template v-else-if="name === 'inventory'">
      <template v-if="active">
        <path fill="currentColor" stroke="none" d="M12 3L3 8V18L12 23L21 18V8L12 3Z" />
      </template>
      <template v-else>
        <path d="M21 8l-9-5-9 5v10l9 5 9-5z" />
        <path d="M3 8l9 5 9-5" />
        <path d="M12 13v10" />
      </template>
    </template>

    <template v-else-if="name === 'products'">
      <template v-if="active">
        <path
          fill-rule="evenodd"
          clip-rule="evenodd"
          fill="currentColor"
          stroke="none"
          d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z M7.5 6A1.5 1.5 0 1 0 7.5 9 1.5 1.5 0 0 0 7.5 6Z"
        />
      </template>
      <template v-else>
        <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
        <circle cx="7.5" cy="7.5" r="1.5" />
      </template>
    </template>

    <template v-else-if="name === 'suppliers'">
      <path d="M3 16V6a2 2 0 0 1 2-2h10v12H3z" />
      <path d="M15 8h4l2 3v5h-6V8z" />
      <circle cx="7.5" cy="18.5" r="1.5" />
      <circle cx="17.5" cy="18.5" r="1.5" />
    </template>

    <template v-else-if="name === 'reports'">
      <path d="M3 3v18h18" />
      <path d="M7 14l4-4 4 4 5-6" />
    </template>

    <template v-else-if="name === 'theme'">
      <path d="M12 3v2" />
      <path d="M12 19v2" />
      <path d="M4.22 4.22l1.42 1.42" />
      <path d="M18.36 18.36l1.42 1.42" />
      <path d="M3 12h2" />
      <path d="M19 12h2" />
      <path d="M4.22 19.78l1.42-1.42" />
      <path d="M18.36 5.64l1.42-1.42" />
      <circle cx="12" cy="12" r="4" />
    </template>

    <template v-else-if="name === 'settings'">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 9 19.37a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15 1.7 1.7 0 0 0 3.08 14H3v-4h.08A1.7 1.7 0 0 0 4.63 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.63 1.7 1.7 0 0 0 10 3.08V3h4v.08A1.7 1.7 0 0 0 15 4.63a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 9 1.7 1.7 0 0 0 20.92 10H21v4h-.08A1.7 1.7 0 0 0 19.4 15z" />
    </template>

    <template v-else-if="name === 'users'">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </template>

    <template v-else-if="name === 'search'">
      <circle cx="11" cy="11" r="7" />
      <path d="m16 16 4 4" />
    </template>

    <template v-else-if="name === 'alert'">
      <path d="M10.3 4.5 2 19a1 1 0 0 0 .9 1.5h18.2a1 1 0 0 0 .9-1.5L13.7 4.5a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 16h.01" />
    </template>

    <template v-else-if="name === 'clock'">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </template>

    <template v-else-if="name === 'edit'">
      <path d="m14 5 5 5M4 20l5-1L20 8a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15l-1 5Z" />
    </template>

    <template v-else-if="name === 'rollback'">
      <path d="M4 10a8 8 0 1 1 2 8M4 4v6h6" />
    </template>

    <template v-else-if="name === 'check'">
      <path d="m5 12 4 4L19 6" />
    </template>

    <template v-else>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="M7 10l5-5 5 5" />
      <path d="M12 15V5" />
    </template>
  </svg>
</template>
