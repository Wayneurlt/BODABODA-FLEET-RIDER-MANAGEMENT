<script setup lang="ts">
/**
 * Original flat illustration: a bodaboda rider on a motorcycle with a delivery box,
 * drawn in the brand ramp. Decorative by default; pass `title` to expose it to AT.
 * `bare` drops the backdrop blob, ground shadow and speed lines and adds wheel spokes
 * (class `bm-wheel`, rotating about each hub) for the moving splash screen.
 */
const props = withDefaults(defineProps<{ title?: string; waving?: boolean; bare?: boolean }>(), { waving: false, bare: false });
const titleId = `bm-illus-${Math.random().toString(36).slice(2, 8)}`;
</script>

<template>
  <svg
    viewBox="0 0 360 280"
    xmlns="http://www.w3.org/2000/svg"
    :role="props.title ? 'img' : undefined"
    :aria-hidden="props.title ? undefined : 'true'"
    :aria-labelledby="props.title ? titleId : undefined"
  >
    <title v-if="props.title" :id="titleId">{{ props.title }}</title>
    <!-- backdrop blob -->
    <path
      v-if="!props.bare"
      d="M96 70c28-34 92-44 138-22 40 19 62 56 58 98-4 43-40 76-86 86-52 11-112-6-132-48-17-36-4-80 22-114z"
      fill="#d5ecb2"
    />
    <!-- ground shadow -->
    <ellipse v-if="!props.bare" cx="186" cy="246" rx="128" ry="8" fill="#b4db7c" opacity=".7" />
    <!-- speed lines -->
    <g v-if="!props.bare" stroke="#b4db7c" stroke-width="5" stroke-linecap="round">
      <line x1="18" y1="176" x2="54" y2="176" />
      <line x1="30" y1="194" x2="58" y2="194" />
    </g>

    <!-- rear wheel -->
    <g>
      <circle cx="104" cy="214" r="31" fill="#1e2217" />
      <circle cx="104" cy="214" r="17" fill="#5f6656" />
      <g v-if="props.bare" class="bm-wheel" style="transform-origin: 104px 214px">
        <path d="M104 199v30M89 214h30" stroke="#c9cfbf" stroke-width="3" stroke-linecap="round" />
      </g>
      <circle cx="104" cy="214" r="6" fill="#c9cfbf" />
    </g>
    <!-- front wheel -->
    <g>
      <circle cx="272" cy="214" r="31" fill="#1e2217" />
      <circle cx="272" cy="214" r="17" fill="#5f6656" />
      <g v-if="props.bare" class="bm-wheel" style="transform-origin: 272px 214px">
        <path d="M272 199v30M257 214h30" stroke="#c9cfbf" stroke-width="3" stroke-linecap="round" />
      </g>
      <circle cx="272" cy="214" r="6" fill="#c9cfbf" />
    </g>

    <!-- front fork -->
    <path d="M272 214 250 140" stroke="#8c9381" stroke-width="7" stroke-linecap="round" />
    <!-- exhaust -->
    <path d="M70 200h62" stroke="#8c9381" stroke-width="8" stroke-linecap="round" />

    <!-- delivery box -->
    <rect x="52" y="104" width="70" height="62" rx="8" fill="#3d5c17" />
    <rect x="52" y="104" width="70" height="14" rx="6" fill="#4d7a1f" />
    <path d="M78 134h22" stroke="#8dc63f" stroke-width="5" stroke-linecap="round" />

    <!-- frame / tank / body -->
    <path d="M96 172c10-14 36-20 70-20h44c22 0 36 8 44 22l10 18H118c-12 0-22-8-22-20z" fill="#2f4712" />
    <path d="M176 150c8-14 26-22 46-20l24 4-6 22h-56z" fill="#4d7a1f" />
    <path d="M196 148c8-8 22-12 36-10" stroke="#8dc63f" stroke-width="4" stroke-linecap="round" fill="none" />
    <!-- engine block -->
    <rect x="160" y="176" width="54" height="30" rx="8" fill="#3d5c17" />
    <path d="M168 186h38M168 196h38" stroke="#24360d" stroke-width="3" stroke-linecap="round" />
    <!-- seat -->
    <path d="M110 150c6-8 18-10 30-10h40c6 0 8 8 2 10z" fill="#5a3a1c" />
    <!-- rear fender -->
    <path d="M72 186c6-18 24-28 44-26" stroke="#4d7a1f" stroke-width="9" stroke-linecap="round" fill="none" />
    <!-- headlight & handlebar -->
    <path d="M244 132l16-20" stroke="#15180f" stroke-width="6" stroke-linecap="round" />
    <path d="M254 112h16" stroke="#15180f" stroke-width="6" stroke-linecap="round" />
    <ellipse cx="262" cy="140" rx="10" ry="8" fill="#e0edf9" stroke="#1d5c96" stroke-width="2" />
    <!-- mirror -->
    <path d="M250 112l-4-16" stroke="#5f6656" stroke-width="3" stroke-linecap="round" />
    <circle cx="245" cy="92" r="7" fill="#c9cfbf" />

    <!-- rider: leg -->
    <path d="M150 146c14 0 36 4 46 16l10 30" stroke="#15180f" stroke-width="18" stroke-linecap="round" fill="none" />
    <path d="M200 196h20" stroke="#1e2217" stroke-width="10" stroke-linecap="round" />
    <!-- rider: torso (jacket) -->
    <path d="M140 150c-4-30 4-58 22-70 14-8 34-4 42 10l12 44c-14 10-40 18-76 16z" fill="#4d7a1f" />
    <!-- reflective strip -->
    <path d="M150 128c18 4 40 2 58-6" stroke="#d5ecb2" stroke-width="5" stroke-linecap="round" fill="none" />
    <!-- arm -->
    <path
      v-if="!props.waving"
      d="M186 98c18 8 36 18 58 18"
      stroke="#3d5c17"
      stroke-width="15"
      stroke-linecap="round"
      fill="none"
    />
    <circle v-if="!props.waving" cx="252" cy="114" r="7" fill="#8b5a33" />
    <g v-else>
      <path d="M182 96c18 -6 30-24 36-44" stroke="#3d5c17" stroke-width="15" stroke-linecap="round" fill="none" />
      <circle cx="220" cy="46" r="8" fill="#8b5a33" />
    </g>
    <!-- neck & face -->
    <rect x="170" y="62" width="16" height="16" rx="4" fill="#8b5a33" />
    <!-- helmet -->
    <path d="M150 52c0-22 18-38 40-36 20 2 32 18 32 36v8h-72z" fill="#4d7a1f" />
    <path d="M150 58h74c4 0 6 4 4 8l-4 6h-74z" fill="#2f4712" />
    <path d="M196 40c10 0 20 6 24 16h-24z" fill="#1a2709" opacity=".85" />
    <path d="M162 30c8-8 18-10 28-8" stroke="#8dc63f" stroke-width="4" stroke-linecap="round" fill="none" />
  </svg>
</template>
