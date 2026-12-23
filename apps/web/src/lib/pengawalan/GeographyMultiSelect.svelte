<script lang="ts">
	type Option = { id: string; label: string; context?: string };
	let { label, options, selected, onChange }: {
		label: string;
		options: Option[];
		selected: string[];
		onChange: (ids: string[]) => void;
	} = $props();

	let search = $state('');
	let matches = $derived.by(() => {
		const query = search.trim().toLocaleLowerCase('id-ID');
		return options.filter((option) => `${option.label} ${option.context ?? ''}`.toLocaleLowerCase('id-ID').includes(query));
	});
</script>

<details class="geography-picker">
	<summary>
		<span class="picker-label">{label}</span>
		<span class="picker-value">{selected.length ? `${selected.length} dipilih` : 'Semua'}</span>
		<span class="chevron" aria-hidden="true"></span>
	</summary>
	<div class="picker-body">
		<input type="search" aria-label={`Cari ${label}`} placeholder={`Cari ${label}`} bind:value={search} />
		{#if selected.length}<button type="button" class="clear" onclick={() => onChange([])}>Hapus pilihan {label}</button>{/if}
		<div class="options" role="group" aria-label={`Pilihan ${label}`}>
			{#each matches as option (option.id)}
				<label>
					<input type="checkbox" checked={selected.includes(option.id)}
						onchange={(event) => onChange(event.currentTarget.checked ? [...selected, option.id] : selected.filter((id) => id !== option.id))} />
					<span>{option.label}{#if option.context}<small>{option.context}</small>{/if}</span>
				</label>
			{:else}<p class="pg-muted">Tidak ada pilihan yang cocok.</p>{/each}
		</div>
	</div>
</details>

<style>
	.geography-picker { position: relative; min-width: 0; border: 1px solid var(--line); border-radius: 7px; background: var(--surface); }
	.geography-picker[open] { border-color: color-mix(in srgb, var(--primary) 55%, var(--line)); }
	summary { display: grid; grid-template-columns: minmax(0, 1fr) auto 10px; align-items: center; gap: 10px; min-height: 58px; padding: 9px 12px; cursor: pointer; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	.picker-label { font-size: .875rem; font-weight: 650; }
	.picker-value { color: var(--muted); font-size: .8rem; font-variant-numeric: tabular-nums; }
	.chevron { width: 7px; height: 7px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: rotate(45deg) translateY(-2px); transition: transform 120ms ease; }
	[open] .chevron { transform: rotate(225deg) translate(-1px, -1px); }
	.picker-body { padding: 0 12px 12px; }
	.options { max-height: 210px; overflow-y: auto; margin-top: 8px; }
	.options label { display: flex; align-items: flex-start; gap: 8px; padding: 7px 2px; font-weight: 450; }
	.options input { width: 1rem; height: 1rem; margin: 2px 0 0; flex: 0 0 auto; accent-color: var(--primary); }
	.options small { display: block; color: var(--muted); }
	.clear { color: var(--primary); padding: 8px 0 0; font-size: .8rem; font-weight: 600; }
	@media (prefers-reduced-motion: reduce) { .chevron { transition: none; } }
</style>
