export type TableImageFormat = 'png' | 'jpg';

const maxRows = 500;
const maxCells = 12_000;
const maxPixels = 12_000_000;
const maxImageSide = 8192;

const tableStyles = [
	'display', 'visibility', 'opacity', 'position', 'inset', 'z-index', 'overflow',
	'box-sizing', 'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height',
	'margin', 'padding', 'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
	'border-radius', 'border-collapse', 'border-spacing', 'table-layout', 'caption-side', 'empty-cells',
	'color', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat',
	'box-shadow', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric', 'font-feature-settings',
	'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-indent', 'text-decoration',
	'text-underline-offset', 'text-overflow', 'text-wrap', 'white-space', 'word-break', 'overflow-wrap',
	'vertical-align', 'direction', 'writing-mode', 'list-style', 'align-items', 'align-content', 'align-self',
	'justify-content', 'justify-items', 'justify-self', 'flex-direction', 'flex-wrap', 'flex', 'gap', 'order',
	'grid-template-columns', 'grid-template-rows', 'grid-auto-columns', 'grid-auto-rows', 'grid-auto-flow',
	'grid-column', 'grid-row', 'transform', 'transform-origin', 'appearance', 'fill', 'stroke'
];

function tableBackground(table: HTMLTableElement): string {
	for (let element: HTMLElement | null = table; element; element = element.parentElement) {
		const background = getComputedStyle(element).backgroundColor;
		if (background !== 'rgba(0, 0, 0, 0)') return background;
	}
	return getComputedStyle(table).getPropertyValue('--surface').trim() || '#ffffff';
}

function restoreSpannedColumns(svg: string): string {
	const markup = decodeURIComponent(svg.slice(svg.indexOf(',') + 1));
	const document = new DOMParser().parseFromString(markup, 'image/svg+xml');
	for (const column of document.querySelectorAll<HTMLTableColElement>('col[span], colgroup[span]:not(:has(col))')) {
		// Computed width on a spanned column is the combined width, but CSS applies it to each column.
		if (column.span > 1 && column.style.width.endsWith('px')) {
			column.style.width = `${Number.parseFloat(column.style.width) / column.span}px`;
		}
	}
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(document))}`;
}

async function tableImage(table: HTMLTableElement, format: TableImageFormat, preferredPixelRatio = 2): Promise<Blob> {
	const rows = Array.from(table.rows);
	const dimensions = table.getBoundingClientRect();
	const width = Math.ceil(dimensions.width);
	const height = Math.ceil(dimensions.height);
	if (!rows.length || width === 0 || height === 0) throw new Error('Belum ada tabel yang bisa ditangkap.');
	if (rows.length > maxRows || rows.reduce((count, row) => count + row.cells.length, 0) > maxCells) {
		throw new Error('Tabel terlalu besar untuk ditangkap. Persempit filter atau pilih halaman dengan lebih sedikit baris.');
	}
	const pixelRatio = Math.min(preferredPixelRatio, Math.sqrt(maxPixels / (width * height)), maxImageSide / Math.max(width, height));
	if (pixelRatio < 1) throw new Error('Gambar terlalu besar untuk dibuat. Persempit filter tabel.');

	const { toSvg } = await import('html-to-image');
	if (!table.isConnected) throw new Error('Tabel sudah berubah. Coba capture lagi.');
	const background = tableBackground(table);
	const image = new Image();
	const svg = await toSvg(table, {
		width, height, backgroundColor: background, skipFonts: true, includeStyleProperties: tableStyles,
		style: { margin: '0', boxSizing: 'border-box' },
		filter: (node) => !(node instanceof Element) ||
			(!node.matches('script, iframe, [data-capture-ignore]') && getComputedStyle(node).display !== 'none')
	});
	image.src = table.querySelector('col[span], colgroup[span]') ? restoreSpannedColumns(svg) : svg;
	await image.decode();

	const canvas = document.createElement('canvas');
	canvas.width = Math.floor(width * pixelRatio);
	canvas.height = Math.floor(height * pixelRatio);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Gambar tabel belum dapat dibuat.');
	context.fillStyle = background;
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	const mime = format === 'png' ? 'image/png' : 'image/jpeg';
	return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
		if (blob?.type === mime) resolve(blob);
		else reject(new Error('Gambar tabel belum dapat dibuat.'));
	}, mime, 0.95));
}

export async function copyTableImage(table: HTMLTableElement): Promise<void> {
	if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
		throw new Error('Browser ini belum mendukung salin gambar. Gunakan Unduh PNG.');
	}
	const image = tableImage(table, 'png', 4);
	// Start the Clipboard API during the click, while the browser still grants user activation.
	await Promise.all([navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]), image]);
}

export async function downloadTableImage(table: HTMLTableElement, format: TableImageFormat, filename: string): Promise<void> {
	const blob = await tableImage(table, format);
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = `${filename.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'tabel'}.${format}`;
	document.body.append(link);
	try { link.click(); }
	finally {
		link.remove();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
}
