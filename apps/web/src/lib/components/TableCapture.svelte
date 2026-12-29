<script lang="ts">
	import Icon from '@iconify/svelte';
	import camera from '@iconify-icons/lucide/camera';
	import { copyTableImage, downloadTableImage, type TableImageFormat } from '#lib/table-capture.js';

	let { table, filename = 'tabel' }: { table?: HTMLTableElement; filename?: string } = $props();
	let menu = $state<HTMLDetailsElement>();
	let busy = $state(false);
	let message = $state('');
	let failed = $state(false);

	$effect(() => {
		if (!message) return;
		const timer = window.setTimeout(() => { message = ''; }, failed ? 8000 : 4000);
		return () => window.clearTimeout(timer);
	});

	function closeOnEscape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !menu?.open || !(event.target instanceof Node) || !menu.contains(event.target)) return;
		menu.open = false;
		menu.querySelector('summary')?.focus();
	}

	async function capture(action: 'copy-image' | TableImageFormat) {
		if (!table || busy) return;
		const source = table;
		busy = true;
		message = '';
		failed = false;
		if (menu) menu.open = false;
		menu?.querySelector('summary')?.focus();
		try {
			if (action === 'copy-image') {
				await copyTableImage(source);
				message = 'Gambar tabel disalin. Anda bisa langsung menempelkannya.';
			} else {
				await downloadTableImage(source, action, filename);
				message = `Unduhan ${action.toUpperCase()} dimulai.`;
			}
		} catch (error) {
			failed = true;
			message = error instanceof DOMException
				? error.name === 'NotAllowedError' ? 'Akses clipboard ditolak. Anda bisa mengunduh gambar.' : 'Capture tabel belum berhasil di browser ini.'
				: error instanceof Error ? error.message : 'Capture tabel belum berhasil.';
		} finally { busy = false; }
	}
</script>

<svelte:window onkeydown={closeOnEscape} />

<div class="table-capture">
	<details bind:this={menu}>
		<summary><Icon icon={camera} width="16" height="16" aria-hidden="true" /> Capture tabel</summary>
		<div class="capture-options">
			<button type="button" disabled={busy || !table} onclick={() => void capture('copy-image')}>Salin gambar</button>
			<button type="button" disabled={busy || !table} onclick={() => void capture('png')}>Unduh PNG</button>
			<button type="button" disabled={busy || !table} onclick={() => void capture('jpg')}>Unduh JPG</button>
		</div>
	</details>
	<span class="capture-status" class:failed role="status">{busy ? 'Menyiapkan tabel…' : message}</span>
</div>

<style>
	.table-capture { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; }
	details { position: relative; }
	summary { display: flex; align-items: center; gap: 7px; min-height: 36px; padding: 5px 10px; border: 1px solid var(--line); border-radius: 7px; color: var(--text); background: var(--surface); font-size: .82rem; font-weight: 650; cursor: pointer; list-style: none; }
	summary::-webkit-details-marker { display: none; }
	details[open] summary, summary:hover { background: var(--raised); }
	.capture-options { position: absolute; inset-block-start: calc(100% + 4px); inset-inline-end: 0; z-index: 4; min-width: 136px; padding: 4px; border: 1px solid var(--line); border-radius: 7px; background: var(--surface); box-shadow: var(--shadow); }
	.capture-options button { display: block; width: 100%; padding: 7px 9px; border: 0; border-radius: 4px; color: var(--text); background: transparent; text-align: start; font: inherit; font-size: .82rem; cursor: pointer; }
	.capture-options button:hover { background: var(--raised); }
	.capture-options button:disabled { opacity: .55; cursor: default; }
	:is(summary, button):focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
	.capture-status { color: var(--muted); font-size: .8rem; }
	.capture-status:empty { display: none; }
	.capture-status.failed { color: var(--danger-text); }
</style>
