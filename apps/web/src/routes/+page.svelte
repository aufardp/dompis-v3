<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import Icon from '@iconify/svelte';
	import layoutDashboard from '@iconify-icons/lucide/layout-dashboard';
	import chartNoAxesCombined from '@iconify-icons/lucide/chart-no-axes-combined';
	import tableProperties from '@iconify-icons/lucide/table-properties';
	import fileChartColumn from '@iconify-icons/lucide/file-chart-column';
	import sun from '@iconify-icons/lucide/sun';
	import moon from '@iconify-icons/lucide/moon';
	import arrowRight from '@iconify-icons/lucide/arrow-right';
	import circleHelp from '@iconify-icons/lucide/circle-help';
	import { authenticatedDestination } from '../lib/components/admin/user-management';

	const productAreas = [
		{ label: 'Ticket Management', icon: layoutDashboard },
		{ label: 'Semesta', icon: chartNoAxesCombined },
		{ label: 'Rekap Workorder', icon: tableProperties },
		{ label: 'Detail WO HI', icon: fileChartColumn }
	];

	type LoginResponse = {
		user?: {
			displayName?: unknown;
			username?: unknown;
		};
	};

	type CsrfResponse = { csrfToken?: unknown };
	type SessionResponse = { displayName?: unknown; globalScope?: unknown; permissions?: unknown; mustChangePassword?: unknown };

	class HttpResponseError extends Error {
		readonly requestId: string | null;

		constructor(message: string, requestId: string | null) {
			super(message);
			this.requestId = requestId;
		}
	}

	function readRequestId(response: Response): string | null {
		const requestId = response.headers.get('x-request-id');
		return requestId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)
			? requestId
			: null;
	}

	let username = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let currentUser = $state<string | null>(null);
	let canReadTickets = $state(false);
	let mustChangePassword = $state(false);
	let canManageUsers = $state(false);
	let canManageOrganization = $state(false);
	let canReadAudit = $state(false);
	let checkingSession = $state(true);
	let submitting = $state(false);
	let retryAfterSeconds = $state(0);
	let theme = $state<'light' | 'dark'>('dark');
	let message = $state('');
	let messageKind = $state<'error' | 'success' | 'info'>('info');
	let retryTimer: ReturnType<typeof setInterval> | undefined;

	onMount(() => {
		let storedTheme: string | null = null;
		try { storedTheme = window.localStorage.getItem('dompis-theme'); } catch { /* Storage may be disabled by browser policy. */ }
		const systemPrefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
		applyTheme(storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : systemPrefersLight ? 'light' : 'dark');
		void checkSession();
		return () => clearRetryTimer();
	});

	function applyTheme(nextTheme: 'light' | 'dark'): void {
		theme = nextTheme;
		document.documentElement.dataset.theme = nextTheme;
		const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (themeColor) themeColor.content = nextTheme === 'light' ? '#F3F5F7' : '#111820';
	}

	function toggleTheme(): void {
		const nextTheme = theme === 'dark' ? 'light' : 'dark';
		try { window.localStorage.setItem('dompis-theme', nextTheme); } catch { /* Theme still changes for this page view. */ }
		applyTheme(nextTheme);
	}

	function clearRetryTimer(): void {
		if (retryTimer !== undefined) clearInterval(retryTimer);
		retryTimer = undefined;
	}

	function startRetryCountdown(response: Response): void {
		const retryAfter = Number(response.headers.get('retry-after'));
		if (!Number.isInteger(retryAfter) || retryAfter < 1) return;

		clearRetryTimer();
		retryAfterSeconds = Math.min(retryAfter, 900);
		message = 'Terlalu banyak percobaan masuk. Tunggu sebelum mencoba kembali.';
		messageKind = 'error';
		retryTimer = setInterval(() => {
			if (retryAfterSeconds <= 1) {
				clearRetryTimer();
				retryAfterSeconds = 0;
				message = 'Waktu tunggu selesai. Anda dapat mencoba kembali.';
				messageKind = 'info';
				return;
			}
			retryAfterSeconds -= 1;
		}, 1000);
	}

	async function checkSession(): Promise<void> {
		try {
			const response = await fetch('/auth/me', {
				credentials: 'same-origin',
				cache: 'no-store'
			});
			if (response.ok) {
				const payload = await response.json() as SessionResponse;
				currentUser = typeof payload.displayName === 'string' && payload.displayName.trim().length > 0
					? payload.displayName
					: 'Pengguna DOMPIS';
				updateCapabilities(payload);
				const destination = authenticatedDestination(mustChangePassword, canReadTickets);
				if (destination !== '/') await goto(destination, { replaceState: true });
			}
			else if (response.status >= 500) {
				const requestId = readRequestId(response);
				messageKind = 'error';
				message = requestId
					? `Layanan autentikasi belum tersedia. Referensi: ${requestId}.`
					: 'Layanan autentikasi belum tersedia. Coba lagi beberapa saat.';
			}
		} catch {
			messageKind = 'error';
			message = 'Layanan autentikasi belum dapat dijangkau. Form masuk tetap tersedia.';
		} finally {
			checkingSession = false;
		}
	}

	async function requestCsrfToken(): Promise<string> {
		const response = await fetch('/auth/csrf', {
			credentials: 'same-origin',
			cache: 'no-store'
		});
		if (!response.ok) throw new HttpResponseError('csrf_unavailable', readRequestId(response));
		const payload = await response.json() as CsrfResponse;
		if (typeof payload.csrfToken !== 'string' || payload.csrfToken.length !== 43) {
			throw new Error('csrf_invalid');
		}
		return payload.csrfToken;
	}

	async function submitLogin(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (submitting || retryAfterSeconds > 0) return;

		submitting = true;
		message = '';
		let requestId: string | null = null;
		try {
			const csrfToken = await requestCsrfToken();
			const response = await fetch('/auth/login', {
				method: 'POST',
				credentials: 'same-origin',
				cache: 'no-store',
				headers: {
					'content-type': 'application/json',
					'x-csrf-token': csrfToken
				},
				body: JSON.stringify({ username: username.trim(), password })
			});
			requestId = readRequestId(response);

			if (response.status === 401) {
				messageKind = 'error';
				message = 'Username atau password tidak sesuai.';
				return;
			}
			if (response.status === 403) {
				messageKind = 'error';
				message = 'Permintaan tidak dapat diverifikasi. Muat ulang halaman lalu coba lagi.';
				return;
			}
			if (response.status === 429) {
				startRetryCountdown(response);
				if (retryAfterSeconds === 0) {
					messageKind = 'error';
					message = 'Terlalu banyak percobaan masuk. Tunggu beberapa saat sebelum mencoba lagi.';
				}
				return;
			}
			if (!response.ok) throw new Error('login_unavailable');

			const payload = await response.json() as LoginResponse;
			const displayName = payload.user?.displayName;
			currentUser = typeof displayName === 'string' && displayName.trim().length > 0
				? displayName
				: 'Pengguna DOMPIS';
			const ticketAccessGranted = await loadUserCapabilities();
			password = '';
			showPassword = false;
			messageKind = 'success';
			message = 'Sesi DOMPIS Anda sudah aktif.';
			const destination = authenticatedDestination(mustChangePassword, ticketAccessGranted);
			if (destination !== '/') await goto(destination);
		} catch (error: unknown) {
			messageKind = 'error';
			const failureRequestId = error instanceof HttpResponseError ? error.requestId : requestId;
			message = failureRequestId
				? `Layanan masuk belum dapat dijangkau. Coba lagi beberapa saat. Referensi: ${failureRequestId}.`
				: 'Layanan masuk belum dapat dijangkau. Coba lagi beberapa saat.';
		} finally {
			submitting = false;
		}
	}

	function updateCapabilities(payload: SessionResponse): void {
		const permissions = Array.isArray(payload.permissions) ? payload.permissions : [];
		canReadTickets = permissions.includes('tickets.read');
		mustChangePassword = payload.mustChangePassword === true;
		canManageUsers = payload.globalScope === true && permissions.includes('users.manage');
		canManageOrganization = payload.globalScope === true && permissions.includes('organization.manage');
		canReadAudit = payload.globalScope === true && permissions.includes('audit.read');
	}

	async function loadUserCapabilities(): Promise<boolean> {
		try {
			const response = await fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' });
			if (!response.ok) return false;
			const payload = await response.json() as SessionResponse;
			updateCapabilities(payload);
			return canReadTickets;
		} catch { canReadTickets = false; mustChangePassword = false; canManageUsers = false; canManageOrganization = false; canReadAudit = false; return false; }
	}

	async function logout(): Promise<void> {
		if (submitting) return;
		submitting = true;
		message = '';
		let requestId: string | null = null;
		try {
			const csrfToken = await requestCsrfToken();
			const response = await fetch('/auth/logout', {
				method: 'POST',
				credentials: 'same-origin',
				cache: 'no-store',
				headers: { 'x-csrf-token': csrfToken }
			});
			requestId = readRequestId(response);
			if (!response.ok) throw new Error('logout_failed');
			currentUser = null;
			canReadTickets = false;
			canManageUsers = false;
			canManageOrganization = false;
			canReadAudit = false;
			username = '';
			password = '';
			showPassword = false;
			messageKind = 'success';
			message = 'Anda sudah keluar dari DOMPIS.';
		} catch (error: unknown) {
			messageKind = 'error';
			const failureRequestId = error instanceof HttpResponseError ? error.requestId : requestId;
			message = failureRequestId
				? `Sesi belum dapat ditutup. Periksa koneksi lalu coba lagi. Referensi: ${failureRequestId}.`
				: 'Sesi belum dapat ditutup. Periksa koneksi lalu coba lagi.';
		} finally {
			submitting = false;
		}
	}
</script>

<svelte:head>
	<title>Masuk · DOMPIS</title>
	<meta name="description" content="Masuk ke ruang kerja DOMPIS." />
	<meta name="page-type" content="software" />
	<meta name="site-kind" content="software" />
	<meta name="theme-color" content="#111820" />
</svelte:head>

<a class="skip-link" href="#login-panel">Lewati ke form masuk</a>

<main class="page-shell">
	<section class="introduction" aria-labelledby="page-title">
		<a class="wordmark" href="/" aria-label="DOMPIS, halaman masuk">
			<span class="brand-mark" aria-hidden="true">D</span>
			<span>DOMPIS - OPS</span>
		</a>

		<div class="intro-copy">
			<p class="eyebrow"><span></span> OPERATIONAL WORKSPACE</p>
			<h1 id="page-title">Ticket dan work order, satu ruang kerja.</h1>
			<p class="intro-description">
				Masuk dengan akun DOMPIS. Data mengikuti permission dan cakupan wilayah akun Anda.
			</p>

			<div class="product-map" aria-label="Menu utama DOMPIS">
				<div class="map-heading">
					<span>AREA KERJA</span>
					<span>4 menu</span>
				</div>
				<ul>
					{#each productAreas as area (area.label)}
						<li><Icon icon={area.icon} width="17" height="17" aria-hidden="true" /><span>{area.label}</span></li>
					{/each}
				</ul>
			</div>
		</div>

		<footer class="page-footer">
			<span>DOMPIS</span>
			<span>Akses internal</span>
		</footer>
	</section>

	<section class="access-panel" id="login-panel" aria-labelledby="form-title">
		<div class="access-card">
			<div class="access-card-top">
				<span class="access-label">AKSES INTERNAL</span>
				<div class="access-actions">
					<button class="theme-toggle" type="button" onclick={toggleTheme} aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}>
						<Icon icon={theme === 'dark' ? sun : moon} width="16" height="16" aria-hidden="true" />
					</button>
				</div>
			</div>

			{#if currentUser}
				<div class="signed-in" aria-live="polite">
					<div class="signed-icon" aria-hidden="true">
						<svg viewBox="0 0 24 24" fill="none">
							<path d="m5 12.5 4.2 4.2L19 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
						</svg>
					</div>
					<p class="eyebrow">SESI TERVERIFIKASI</p>
					<h2 id="form-title">Selamat datang.</h2>
					<p class="user-name">{currentUser}</p>
					<p class="form-note">Akses ticket dan laporan tetap dibatasi oleh permission serta scope akun Anda.</p>
					{#if canReadTickets}<a class="primary-button" href="/ticket-management">Buka Ticket Management</a>{/if}
					{#if canManageUsers}
						<a class="primary-button" href="/admin/users">Kelola pengguna</a>
					{/if}
					{#if canManageOrganization}
						<a class="primary-button" href="/admin/organization">Kelola organisasi</a>
					{/if}
					{#if canReadAudit}
						<a class="primary-button" href="/admin/audit">Audit log</a>
					{/if}
					<button class="primary-button" type="button" onclick={logout} disabled={submitting}>
						{#if submitting}Memproses…{:else}Keluar dari DOMPIS{/if}
					</button>
					{#if message}
						<p class="notice" class:notice-error={messageKind === 'error'} class:notice-success={messageKind === 'success'} role="status">{message}</p>
					{/if}
				</div>
			{:else}
				<div class="form-heading">
					<p class="eyebrow">SELAMAT DATANG</p>
					<h2 id="form-title">Masuk ke DOPS</h2>
					<p>Gunakan username dan password akun Anda.</p>
				</div>

				<form onsubmit={submitLogin} id="login-form">
					<div class="field">
						<label for="username">Username</label>
						<input
							id="username"
							name="username"
							type="text"
							bind:value={username}
							autocomplete="username"
							maxlength="160"
							required
							disabled={submitting || checkingSession}
							placeholder="Masukkan username"
						/>
					</div>

					<div class="field">
						<div class="password-label-row">
							<label for="password">Password</label>
						</div>
						<div class="password-input-wrap">
							<input
								id="password"
								name="password"
								type={showPassword ? 'text' : 'password'}
								bind:value={password}
								autocomplete="current-password"
								maxlength="1024"
								required
								disabled={submitting || checkingSession}
								placeholder="Masukkan password"
							/>
							<button
								class="password-toggle"
								type="button"
								aria-controls="password"
								aria-pressed={showPassword}
								aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
								disabled={submitting || checkingSession}
								onclick={() => showPassword = !showPassword}
							>
								{showPassword ? 'Sembunyi' : 'Lihat'}
							</button>
						</div>
					</div>

					{#if message}
						<p class="notice" class:notice-error={messageKind === 'error'} class:notice-success={messageKind === 'success'} role={messageKind === 'error' ? 'alert' : 'status'}>
							{message}{#if retryAfterSeconds > 0}<span aria-hidden="true"> {retryAfterSeconds} detik</span>{/if}
						</p>
					{/if}

					<button class="primary-button" type="submit" disabled={submitting || checkingSession || retryAfterSeconds > 0 || !username || !password}>
						{#if checkingSession}Memeriksa sesi…{:else if submitting}Memverifikasi…{:else}Masuk ke ruang kerja{/if}
						<Icon icon={arrowRight} width="18" height="18" aria-hidden="true" />
					</button>
				</form>

				<div class="support-note">
					<Icon icon={circleHelp} width="17" height="17" aria-hidden="true" />
					<p>Perlu bantuan akun? Hubungi administrator DOMPIS.</p>
				</div>
			{/if}
		</div>
		<p class="privacy-note">Jangan bagikan password atau gunakan perangkat bersama untuk menyimpan sesi.</p>
	</section>
</main>

<style>
	:global(::selection) { background: var(--dompis-red); color: #ffffff; }

	.skip-link {
		position: fixed;
		z-index: 5;
		left: 16px;
		top: 12px;
		transform: translateY(-160%);
		padding: 12px 16px;
		border-radius: 6px;
		background: var(--dompis-red-deep);
		color: #fff;
	}
	.skip-link:focus { transform: translateY(0); }

	.page-shell {
		width: 100%;
		min-height: 100svh;
		max-width: 1600px;
		margin: 0 auto;
		display: grid;
		grid-template-columns: minmax(0, 1.08fr) minmax(420px, 0.92fr);
		background: var(--dompis-canvas);
	}
	.introduction {
		min-width: 0;
		min-height: 100svh;
		padding: 36px clamp(32px, 6.4vw, 92px) 28px;
		display: flex;
		flex-direction: column;
		background: var(--dompis-canvas);
	}
	.wordmark {
		width: fit-content;
		display: inline-flex;
		align-items: center;
		gap: 11px;
		color: var(--dompis-text);
		font-size: 15px;
		font-weight: 750;
		letter-spacing: 0.105em;
		text-decoration: none;
	}
	.brand-mark {
		width: 32px;
		height: 32px;
		display: grid;
		place-items: center;
		border-radius: 7px;
		background: var(--dompis-red);
		color: #fff;
		font-size: 17px;
		font-weight: 650;
		letter-spacing: -0.06em;
	}
	.intro-copy {
		width: min(100%, 620px);
		margin: auto 0;
		padding: 36px 0;
	}
	.eyebrow {
		margin: 0;
		color: var(--dompis-muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.13em;
	}
	.intro-copy > .eyebrow { display: flex; align-items: center; gap: 9px; }
	.intro-copy > .eyebrow span {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--dompis-red);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--dompis-red) 22%, transparent);
	}
	h1 {
		max-width: 590px;
		margin: 25px 0 18px;
		font-size: 52px;
		line-height: 1.07;
		font-weight: 590;
		letter-spacing: -0.04em;
	}
	.intro-description {
		max-width: 480px;
		margin: 0;
		color: var(--dompis-muted);
		font-size: 16px;
		line-height: 1.7;
	}
	.product-map {
		max-width: 500px;
		margin-top: 36px;
		border-top: 1px solid var(--dompis-raised);
	}
	.map-heading {
		padding: 14px 0 8px;
		display: flex;
		justify-content: space-between;
		color: var(--dompis-muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.product-map ul { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 22px; margin: 0; padding: 0; list-style: none; }
	.product-map li {
		min-height: 47px;
		display: flex;
		align-items: center;
		gap: 11px;
		border-bottom: 1px solid var(--dompis-raised);
		color: var(--dompis-text);
		font-size: 12px;
		font-weight: 560;
	}
	.product-map li :global(svg) { flex: 0 0 auto; color: var(--accent-text); }
	.page-footer {
		padding-top: 18px;
		display: flex;
		justify-content: space-between;
		border-top: 1px solid var(--dompis-raised);
		color: var(--dompis-muted);
		font-size: 11px;
	}

	.access-panel {
		width: 100%;
		min-width: 0;
		min-height: 100svh;
		padding: 36px clamp(28px, 5.8vw, 80px);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		background: var(--dompis-surface);
	}
	.access-card {
		width: min(100%, 420px);
		min-width: 0;
		padding: 0;
	}
	.access-card-top {
		margin-bottom: 42px;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.access-actions { display: flex; align-items: center; gap: 10px; }
	.theme-toggle {
		width: 44px;
		min-height: 44px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: transparent;
		color: var(--dompis-text);
		font-size: 12px;
		font-weight: 650;
		cursor: pointer;
	}
	.theme-toggle:hover { border-color: var(--dompis-red); background: color-mix(in srgb, var(--dompis-red) 7%, transparent); }
	.theme-toggle:focus-visible { outline: 2px solid var(--dompis-red); outline-offset: 2px; }
	.access-label {
		color: var(--dompis-muted);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.form-heading .eyebrow { color: var(--dompis-text); }
	h2 {
		margin: 10px 0 8px;
		font-size: 30px;
		line-height: 1.15;
		font-weight: 620;
		letter-spacing: -0.03em;
	}
	.form-heading > p:last-child, .form-note {
		margin: 0;
		color: var(--dompis-muted);
		font-size: 14px;
		line-height: 1.6;
	}
	form { margin-top: 30px; }
	.field + .field { margin-top: 20px; }
	label {
		display: block;
		margin-bottom: 7px;
		color: var(--dompis-text);
		font-size: 13px;
		font-weight: 650;
	}
	input {
		width: 100%;
		min-height: 50px;
		padding: 0 14px;
		border: 1px solid var(--line);
		border-radius: 6px;
		outline: none;
		background: var(--dompis-raised);
		color: var(--dompis-text);
		font-size: 14px;
		transition: border-color 140ms ease, box-shadow 140ms ease;
	}
	.password-input-wrap { position: relative; }
	.password-input-wrap input { padding-right: 78px; }
	.password-toggle {
		position: absolute;
		top: 2px;
		right: 2px;
		min-width: 44px;
		min-height: 44px;
		padding: 0 7px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--dompis-text);
		font-size: 12px;
		font-weight: 650;
		cursor: pointer;
	}
	.password-toggle:hover:not(:disabled) { background: var(--dompis-red-deep); }
	.password-toggle:focus-visible { outline: 2px solid var(--dompis-text); outline-offset: 1px; }
	.password-toggle:disabled { color: var(--dompis-muted); cursor: wait; }
	input::placeholder { color: var(--dompis-muted); }
	input:hover { border-color: var(--dompis-muted); }
	input:focus { border-color: var(--dompis-red); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dompis-red) 20%, transparent); }
	input:disabled { background: var(--dompis-surface); color: var(--dompis-muted); }
	.password-label-row { display: flex; justify-content: space-between; align-items: baseline; }
	.primary-button {
		width: 100%;
		min-height: 50px;
		margin-top: 24px;
		padding: 0 16px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		border: 1px solid var(--dompis-red);
		border-radius: 6px;
		background: var(--dompis-red);
		color: #fff;
		font-size: 14px;
		font-weight: 650;
		cursor: pointer;
		transition: background-color 140ms ease, transform 140ms ease, box-shadow 140ms ease;
	}
	.primary-button:hover:not(:disabled) { background: var(--dompis-red-deep); box-shadow: 0 5px 14px rgba(0, 0, 0, 0.24); }
	.primary-button:active:not(:disabled) { transform: translateY(1px); }
	.primary-button:focus-visible { outline: 3px solid var(--dompis-muted); outline-offset: 3px; }
	.primary-button:disabled { border-color: var(--line); background: var(--dompis-raised); color: var(--dompis-muted); opacity: 1; cursor: not-allowed; box-shadow: none; }
	.primary-button :global(svg) { flex: 0 0 auto; }
	.support-note {
		margin-top: 30px;
		display: flex;
		align-items: flex-start;
		gap: 10px;
	}
	.support-note :global(svg) { flex: 0 0 auto; margin-top: 2px; color: var(--accent-text); }
	.support-note p { margin: 0; color: var(--dompis-muted); font-size: 12px; line-height: 1.6; }
	.privacy-note { max-width: 440px; margin: 17px 0 0; color: var(--dompis-muted); font-size: 11px; line-height: 1.6; text-align: center; }
	.notice {
		margin: 16px 0 0;
		padding: 11px 12px;
		border: 1px solid var(--dompis-raised);
		border-radius: 6px;
		background: var(--dompis-surface);
		color: var(--dompis-muted);
		font-size: 13px;
		line-height: 1.5;
	}
	.notice-error { border-color: var(--dompis-red); background: var(--dompis-red-deep); color: #fff; }
	.notice-success { border-color: var(--dompis-muted); background: var(--dompis-surface); color: var(--dompis-text); }
	.signed-in { padding-bottom: 4px; }
	.signed-icon {
		width: 44px;
		height: 44px;
		margin-bottom: 27px;
		display: grid;
		place-items: center;
		border: 1px solid var(--dompis-muted);
		border-radius: 50%;
		background: var(--dompis-surface);
		color: var(--dompis-muted);
	}
	.signed-icon svg { width: 22px; height: 22px; }
	.user-name { margin: 0 0 10px; color: var(--dompis-text); font-size: 15px; font-weight: 650; }

	@media (prefers-reduced-motion: reduce) {
		*, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
	}
	@media (max-width: 900px) {
		.page-shell { grid-template-columns: minmax(0, 1fr) minmax(360px, 0.9fr); }
		.introduction { padding-right: 34px; padding-left: 34px; }
		.access-panel { padding-right: 24px; padding-left: 24px; }
		h1 { font-size: 44px; }
	}
	@media (max-width: 820px) {
		.page-shell { width: 100%; max-width: 100%; min-height: 100svh; grid-template-columns: minmax(0, 1fr); overflow-x: clip; }
		.introduction { width: 100%; min-width: 0; max-width: 100%; min-height: auto; padding: 24px 26px 0; }
		.intro-copy { min-width: 0; width: 100%; margin: 36px 0 0; padding: 0 0 25px; }
		h1 { width: 100%; max-width: 620px; margin: 17px 0 12px; font-size: 36px; overflow-wrap: anywhere; }
		.intro-description { width: 100%; font-size: 14px; overflow-wrap: anywhere; }
		.product-map { margin-top: 25px; }
		.product-map ul { gap: 0 18px; }
		.product-map li { min-height: 42px; }
		.page-footer { display: none; }
		.access-panel { width: 100%; min-width: 0; max-width: 100%; min-height: auto; padding: 24px 26px 30px; align-items: stretch; }
		.access-card { min-width: 0; width: min(100%, 480px); max-width: 100%; margin: 0 auto; }
		.field, .password-input-wrap { width: 100%; min-width: 0; max-width: 100%; }
		.access-card-top { margin-bottom: 34px; flex-wrap: wrap; }
		.access-actions { min-width: 0; }
		.privacy-note { margin-right: auto; margin-left: auto; }
	}
	@media (max-width: 600px) {
		.introduction { padding-right: 20px; padding-left: 20px; }
		.intro-copy { margin-top: 28px; padding-bottom: 18px; }
		.product-map { display: none; }
		.access-panel { padding-top: 20px; }
		.access-card-top { margin-bottom: 26px; }
		form { margin-top: 25px; }
		.support-note { margin-top: 22px; }
		.privacy-note { margin-top: 12px; }
	}
	@media (max-width: 360px) {
		.introduction { padding-right: 16px; padding-left: 16px; }
		.access-panel { padding-right: 12px; padding-left: 12px; }
		h1 { font-size: 32px; }
	}
</style>
