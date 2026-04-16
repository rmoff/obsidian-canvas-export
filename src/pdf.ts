interface ElectronBrowserWindow {
	loadURL(url: string): Promise<void>;
	webContents: {
		printToPDF(options: Record<string, unknown>): Promise<Buffer>;
	};
	close(): void;
}

interface ElectronBrowserWindowConstructor {
	new (opts: Record<string, unknown>): ElectronBrowserWindow;
}

export async function generatePDF(html: string, width: number, height: number): Promise<ArrayBuffer> {
	// Try to access Electron's BrowserWindow for PDF rendering
	let BrowserWindow: ElectronBrowserWindowConstructor | undefined;
	try {
		// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron modules are only available via require() in Obsidian's runtime
		const electron = require('electron');
		BrowserWindow = electron.remote?.BrowserWindow || electron.BrowserWindow;
	} catch {
		// noop
	}

	if (!BrowserWindow) {
		try {
			// eslint-disable-next-line @typescript-eslint/no-require-imports -- Electron remote module is only available via require()
			const remote = require('@electron/remote');
			BrowserWindow = remote.BrowserWindow;
		} catch {
			// noop
		}
	}

	if (!BrowserWindow) {
		throw new Error('PDF export requires Electron BrowserWindow which is not available in this environment.');
	}

	const win = new BrowserWindow({
		show: false,
		width: Math.min(width, 16384),
		height: Math.min(height, 16384),
		webPreferences: { offscreen: true },
	});

	try {
		// Use data URL for small HTML, temp approach for large
		const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
		await win.loadURL(dataUrl);

		// Wait for content to render
		await new Promise(resolve => setTimeout(resolve, 500));

		const pdf = await win.webContents.printToPDF({
			printBackground: true,
			landscape: width > height,
			pageSize: { width: width / 96, height: height / 96 }, // inches
			margins: { top: 0, bottom: 0, left: 0, right: 0 },
		});

		return pdf.buffer;
	} finally {
		win.close();
	}
}
