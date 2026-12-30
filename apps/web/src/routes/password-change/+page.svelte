<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';

	let password = $state('');
	let passwordConfirm = $state('');
	let username = $state('');
	let loading = $state(true);
	let submitting = $state(false);
	let errorMessage = $state('');

	onMount(() => { void checkSession(); });

	async function checkSession(): Promise<void> {
		try {
			const response = await fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' });
			if (!response.ok) { await goto('/', { replaceState: true }); return; }
			const session = await response.json() as { mustChangePassword?: unknown; username?: unknown };
			if (session.mustChangePassword !== true) { await goto('/', { replaceState: true }); return; }
			username = typeof session.username === 'string' ? session.username : '';
		} catch {
			errorMessage = 'Sesi belum dapat diperiksa. Muat ulang halaman untuk mencoba lagi.';
		} finally { loading = false; }
	}

	async function changePassword(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (submitting || password.length < 8 || password !== passwordConfirm || password === username) return;
		submitting = true;
		errorMessage = '';
		try {
			const csrfResponse = await fetch('/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
			if (!csrfResponse.ok) throw new Error('csrf_unavailable');
			const csrf = await csrfResponse.json() as { csrfToken?: unknown };
			if (typeof csrf.csrfToken !== 'string') throw new Error('csrf_invalid');
			const response = await fetch('/auth/change-password', {
				method: 'POST', credentials: 'same-origin', cache: 'no-store',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken },
				body: JSON.stringify({ password, passwordConfirm })
			});
			if (!response.ok) throw new Error('password_change_failed');
			password = '';
			passwordConfirm = '';
			await goto('/', { replaceState: true });
		} catch {
			errorMessage = 'Password belum dapat diperbarui. Periksa koneksi dan pastikan password baru berbeda dari username.';
		} finally { submitting = false; }
	}
</script>

<svelte:head>
	<title>Ganti password · DOMPIS</title>
	<meta name="description" content="Buat password baru untuk melanjutkan ke DOMPIS." />
</svelte:head>

<main class="page">
	<section class="card" aria-labelledby="title">
		<p class="eyebrow">KEAMANAN AKUN</p>
		<h1 id="title">Ganti password</h1>
		{#if loading}<p>Memeriksa sesi…</p>
		{:else}
			<p class="intro">Password sementara untuk akun <strong>{username || 'Anda'}</strong> harus diganti sebelum melanjutkan.</p>
			{#if errorMessage}<p class="error" role="alert">{errorMessage}</p>{/if}
			<form onsubmit={changePassword}>
				<label>Password baru<input bind:value={password} type="password" minlength="8" maxlength="1024" autocomplete="new-password" required /></label>
				<label>Ulangi password baru<input bind:value={passwordConfirm} type="password" minlength="8" maxlength="1024" autocomplete="new-password" required /></label>
				<p class="hint">Minimal 8 karakter, tidak boleh sama dengan username, dan isi kedua kolom dengan password yang sama. Tombol aktif setelah semua syarat terpenuhi.</p>
				<button type="submit" disabled={submitting || password.length < 8 || password !== passwordConfirm || password === username}>{submitting ? 'Menyimpan…' : 'Simpan password baru'}</button>
			</form>
		{/if}
	</section>
</main>

<style>
	:global(body){margin:0;background:#111820;color:#e9edf1;font:14px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
	.page{min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 50% 0%,#25333d 0%,#111820 60%)}
	.card{width:min(100%,440px);padding:32px;border:1px solid #35434c;border-radius: var(--radius-surface-large);background:#19232b;box-shadow:0 24px 70px #0005}
	.eyebrow{margin:0 0 8px;color:#9daeb8;font-size:11px;font-weight:700;letter-spacing:.12em}
	h1{margin:0 0 8px;font-size:26px;letter-spacing:-.03em}.intro{margin:0 0 22px;color:#bbc5cb}.intro strong{color:#fff}
	form{display:grid;gap:15px}label{display:grid;gap:7px;font-weight:600}input{width:100%;min-height:44px;padding:10px 12px;border:1px solid #45545e;border-radius:7px;background:#10181e;color:#fff;font:inherit}input:focus-visible,button:focus-visible{outline:2px solid #53a7da;outline-offset:2px}.hint{margin:-8px 0 0;color:#9daeb8;font-size:12px}button{min-height:44px;border:0;border-radius:7px;background:#1978ac;color:white;font:inherit;font-weight:700;cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}.error{padding:10px 12px;border:1px solid #a83a4a;border-radius: var(--radius-surface-compact);color:#ffd5da;background:#4a2028}
</style>
