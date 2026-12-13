<!-- SPDX-License-Identifier: MIT -->
<script lang="ts">
  import { locale } from '#lib/stores/locale';
  import { streak } from '#lib/stores/streak';
</script>

{#if $streak > 0}
  <span
    class="inline-flex items-center gap-1 h-7 px-2 rounded-md font-mono tabular-nums text-xs font-bold shrink-0"
    style="background: var(--accent); border: 1px solid var(--border); color: var(--highlight);"
    role="img"
    title={$locale === 'de' ? `${$streak} Tage Streak` : `${$streak}-day streak`}
    aria-label={$locale === 'de' ? `${$streak} Tage Besuchsstreak` : `${$streak}-day visit streak`}
  >
    <span aria-hidden="true">🔥</span>
    {$streak}
  </span>
{/if}
