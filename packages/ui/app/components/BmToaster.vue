<script setup lang="ts">
import { CircleCheck, CircleX, Info, X } from 'lucide-vue-next';

const { toasts, dismiss } = useToast();
</script>

<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:items-end" aria-live="polite">
      <TransitionGroup enter-from-class="opacity-0 translate-y-2" enter-active-class="transition duration-200" leave-to-class="opacity-0" leave-active-class="transition duration-150">
        <div
          v-for="t in toasts"
          :key="t.id"
          :role="t.tone === 'error' ? 'alert' : 'status'"
          class="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-[16px] border border-line bg-surface p-4 shadow-pop"
        >
          <CircleCheck v-if="t.tone === 'success'" :size="20" class="mt-0.5 shrink-0 text-success" />
          <CircleX v-else-if="t.tone === 'error'" :size="20" class="mt-0.5 shrink-0 text-danger" />
          <Info v-else :size="20" class="mt-0.5 shrink-0 text-info" />
          <div class="min-w-0 flex-1">
            <p class="text-body font-semibold text-ink">{{ t.title }}</p>
            <p v-if="t.description" class="mt-0.5 text-small text-ink-muted">{{ t.description }}</p>
          </div>
          <button type="button" class="-m-2 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-faint hover:text-ink sm:size-8" aria-label="Dismiss" @click="dismiss(t.id)"><X :size="16" /></button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
