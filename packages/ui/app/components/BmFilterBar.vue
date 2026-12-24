<template>
  <!--
    Phones: columns at least 9rem wide, so two per row normally and one per row when the
    phone's text size is turned up (rem grows with it). First control (usually search) is
    always full width. sm+: one wrapping row.
  -->
  <div class="mb-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-end gap-2 sm:flex sm:flex-wrap sm:gap-3 [&>*]:min-w-0 [&>*:first-child]:col-span-full">
    <slot />
  </div>
</template>
