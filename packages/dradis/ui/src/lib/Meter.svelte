<script lang="ts">
  let { value, label, level = 'normal' }: { value: number; label: string; level?: 'normal' | 'warning' | 'critical' } = $props();
</script>

<div class="track {level}" role="meter" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(value)}>
  <div style:width="{Math.min(100, value)}%"></div>
</div>

<style>
  .track {
    --fill: var(--series-1);
    height: 8px;
    border-radius: 4px;
    background: var(--track);
    overflow: hidden;
  }
  .warning {
    --fill: var(--warning);
    background: color-mix(in srgb, var(--warning) 25%, var(--surface));
  }
  .critical {
    --fill: var(--critical);
    background: color-mix(in srgb, var(--critical) 25%, var(--surface));
  }
  .track div {
    height: 100%;
    border-radius: 4px;
    background: var(--fill);
  }
</style>
