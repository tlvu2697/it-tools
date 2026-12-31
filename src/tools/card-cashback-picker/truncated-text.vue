<script setup lang="ts">
const props = defineProps<{ text: string }>();

// Shown only when the text is actually cut off
const show = ref(false);
function onEnter(event: Event) {
  const { scrollWidth, clientWidth } = event.target as HTMLElement;
  show.value = scrollWidth > clientWidth;
}
// Rows are reused across pages
watch(() => props.text, () => show.value = false);
</script>

<template>
  <!-- Naive's tooltip is drawn on the page body, so the table cannot clip it -->
  <n-tooltip trigger="manual" :show="show" style="max-width: 260px">
    <template #trigger>
      <div truncate @mouseenter="onEnter" @mouseleave="show = false">
        {{ text }}
      </div>
    </template>
    {{ text }}
  </n-tooltip>
</template>
