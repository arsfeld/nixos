<script lang="ts">
  // A status mark: colour, shape and word together, so none of them carries it alone.
  let { kind, label }: { kind: 'good' | 'warning' | 'critical' | 'off'; label: string } = $props();
  const mark = { good: '✓', warning: '!', critical: '✕', off: '–' };
</script>

<span class="state {kind}"><i aria-hidden="true">{mark[kind]}</i>{label}</span>

<style>
  .state {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  i {
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    font: 700 10px/1 system-ui;
    color: #fff;
    background: var(--muted);
  }
  .good i {
    background: var(--good);
  }
  .warning i {
    background: var(--warning);
    color: #191919;
  }
  .critical i {
    background: var(--critical);
  }
</style>
