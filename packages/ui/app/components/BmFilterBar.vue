<template>
  <!-- Phones: a two-column grid, first control (usually search) full width. sm+: one wrapping row. -->
  <div class="mb-4 grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap sm:gap-3 [&>*]:min-w-0 [&>*:first-child]:col-span-2">
    <slot />
  </div>
</template>
