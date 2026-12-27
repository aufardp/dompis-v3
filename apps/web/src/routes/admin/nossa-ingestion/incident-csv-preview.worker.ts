import { maxNossaIncidentCsvFileBytes, parseNossaIncidentCsv } from '@dompis/contracts';

async function* textChunks(file: File) {
	const decoder = new TextDecoder('utf-8', { fatal: true });
	const reader = file.stream().getReader();
	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			yield decoder.decode(value, { stream: true });
		}
		yield decoder.decode();
	} finally {
		await reader.cancel();
		reader.releaseLock();
	}
}

self.addEventListener('message', async (event: MessageEvent<{ file: File; maxRows: number }>) => {
	const { file, maxRows } = event.data;
	try {
		if (!file.size || file.size > maxNossaIncidentCsvFileBytes) throw new Error('csv_file_size');
		const preview = await parseNossaIncidentCsv(textChunks(file));
		if (preview.incidents.length > maxRows) throw new Error('csv_row_limit');
		const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
		const digest = Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
		self.postMessage({ preview, digest });
	} catch (error) {
		self.postMessage({ error: error instanceof TypeError ? 'csv_utf8' : error instanceof Error ? error.message : 'csv_malformed' });
	}
});
