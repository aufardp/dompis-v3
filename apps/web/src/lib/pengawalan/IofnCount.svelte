<script lang="ts">
	import type { MttrCnopDetailResult } from '@dompis/contracts';
	let { count, result, context, open }: {
		count: number | undefined;
		result: Extract<MttrCnopDetailResult, 'comply' | 'not_comply'>;
		context: string;
		open: () => void;
	} = $props();
	const number = new Intl.NumberFormat('id-ID');
	const label = $derived(result === 'comply' ? 'Comply' : 'Not Comply');
</script>

{#if count}
	<button type="button" aria-label={`${context}, ${label}, ${number.format(count)} tiket`} onclick={open}>
		{number.format(count)}
	</button>
{:else}
	{count === 0 ? '0' : '—'}
{/if}

<style>
	button {
		padding: 0 2px;
		border: 0;
		background: none;
		color: var(--link, var(--text));
		font: inherit;
		font-weight: 650;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
</style>
