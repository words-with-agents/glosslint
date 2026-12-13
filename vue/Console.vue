<script setup lang="ts">
import { computed } from "vue";
import type { TermReport } from "../src/vitehub/operations.ts";
import GlossaryViewerEntry from "./GlossaryViewerEntry.vue";

const props = defineProps<{ items: TermReport[]; query: string }>();
const q = computed(() => props.query.trim().toLowerCase());
const entries = computed(() =>
  props.items.filter(
    ({ term, findings }) =>
      !q.value ||
      [
        term.term,
        term.description,
        term.nuance,
        term.why,
        ...(term.abbr ?? []),
        ...(term.avoid?.flatMap((item) =>
          typeof item === "string" ? [item] : [item.word, item.why],
        ) ?? []),
        ...Object.values(term.translations ?? {}),
        findings,
      ].some((text) => text?.toLowerCase().includes(q.value)),
  ),
);
</script>

<template>
  <div class="gv">
    <ol v-if="entries.length" class="gv-in">
      <li v-for="entry in entries" :key="entry.id">
        <GlossaryViewerEntry
          :term="entry.term"
          :bad="entry.bad"
          :casing="entry.casing"
          :query="q"
          :level="2"
        >
          <dt>Findings</dt>
          <dd class="findings">{{ entry.findings }}</dd>
        </GlossaryViewerEntry>
      </li>
    </ol>
    <p v-else role="status">No entries match “{{ query }}”.</p>
  </div>
</template>

<style scoped src="./entries.css"></style>
<style scoped>
.gv {
  --gv-label-opacity: 1;
}
.findings {
  white-space: pre-line;
}
</style>
