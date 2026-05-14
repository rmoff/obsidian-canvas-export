import { Plugin, TFile, Notice, Menu } from 'obsidian';
import { buildHTML, buildExcalidraw, buildMermaid, buildD2, getCanvasDimensions, type CanvasData } from './src/converters';
import { generatePDF } from './src/pdf';
import { ExportModal } from './src/export-modal';
import { OverwriteModal, type OverwriteChoice } from './src/overwrite-modal';
import { CanvasExportSettingTab, DEFAULT_SETTINGS, VALID_FORMATS, FORMAT_LABELS, type CanvasExportSettings, type ExportFormat } from './src/settings';

export default class CanvasExportPlugin extends Plugin {
	settings: CanvasExportSettings = DEFAULT_SETTINGS;

	async onload() {
		await this.loadSettings();

		this.addSettingTab(new CanvasExportSettingTab(this.app, this));

		// Per-format commands
		for (const fmt of VALID_FORMATS) {
			this.addCommand({
				id: `export-canvas-${fmt}`,
				name: `Export to ${FORMAT_LABELS[fmt]}`,
				checkCallback: (checking: boolean) => {
					const file = this.app.workspace.getActiveFile();
					if (file?.extension === 'canvas') {
						if (!checking) {
							void this.exportCanvas(
								file,
								[fmt],
								this.settings.groupTitleSize,
								this.settings.outputSubfolder,
							);
						}
						return true;
					}
					return false;
				},
			});
		}

		// Command: Export canvas (with modal for multi-select)
		this.addCommand({
			id: 'export-canvas',
			name: 'Export current canvas...',
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (file?.extension === 'canvas') {
					if (!checking) {
						this.openExportModal(file);
					}
					return true;
				}
				return false;
			},
		});

		// Command: Re-export with last settings
		this.addCommand({
			id: 're-export-canvas',
			name: 'Re-export with last settings',
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (file?.extension === 'canvas' && this.settings.lastFormats.length > 0) {
					if (!checking) {
						void this.exportCanvas(
							file,
							this.settings.lastFormats,
							this.settings.groupTitleSize,
							this.settings.outputSubfolder,
						);
					}
					return true;
				}
				return false;
			},
		});

		// File menu: right-click on .canvas files
		this.registerEvent(
			this.app.workspace.on('file-menu', (menu: Menu, file) => {
				if (file instanceof TFile && file.extension === 'canvas') {
					menu.addItem((item) => {
						item.setTitle('Export canvas...')
							.setIcon('download')
							.onClick(() => {
								this.openExportModal(file);
							});
					});
				}
			})
		);
	}

	async loadSettings() {
		const loaded = (await this.loadData()) as Partial<CanvasExportSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	openExportModal(file: TFile) {
		new ExportModal(this, (formats, groupTitleSize, subfolder) => {
			void this.exportCanvas(file, formats, groupTitleSize, subfolder);
		}).open();
	}

	async exportCanvas(file: TFile, formats: ExportFormat[], groupTitleSize: number, subfolder: string) {
		try {
			const raw = await this.app.vault.read(file);
			const canvas = JSON.parse(raw) as CanvasData;
			const baseName = file.basename;
			const opts = { baseName, groupTitleSize };

			// Determine output directory path
			const fileDir = file.parent?.path || '';
			const outputDir = subfolder ? (fileDir ? fileDir + '/' + subfolder : subfolder) : fileDir;

			// Ensure subfolder exists
			if (subfolder && !(await this.app.vault.adapter.exists(outputDir))) {
				await this.app.vault.createFolder(outputDir);
			}

			const outputs: string[] = [];
			const errors: string[] = [];

			for (const fmt of formats) {
				try {
					let filePath = this.getOutputPath(outputDir, baseName, fmt, formats);

					// Check if file already exists (adapter.exists hits the filesystem,
					// not the vault index — catches files Obsidian hasn't indexed yet)
					if (await this.app.vault.adapter.exists(filePath)) {
						const numberedPath = await this.getNumberedPath(filePath);
						const choice = await this.promptOverwrite(filePath, numberedPath);
						if (choice === 'skip') continue;
						if (choice === 'rename') filePath = numberedPath;
					}

					switch (fmt) {
						case 'html-light': {
							await this.writeFile(filePath, buildHTML(canvas, 'light', opts));
							outputs.push(filePath.split('/').pop() || filePath);
							break;
						}
						case 'html-dark': {
							await this.writeFile(filePath, buildHTML(canvas, 'dark', opts));
							outputs.push(filePath.split('/').pop() || filePath);
							break;
						}
						case 'excalidraw': {
							await this.writeFile(filePath, JSON.stringify(buildExcalidraw(canvas, opts), null, 2));
							outputs.push(filePath.split('/').pop() || filePath);
							break;
						}
						case 'mermaid': {
							await this.writeFile(filePath, buildMermaid(canvas, opts));
							outputs.push(filePath.split('/').pop() || filePath);
							break;
						}
						case 'd2': {
							await this.writeFile(filePath, buildD2(canvas, opts));
							outputs.push(filePath.split('/').pop() || filePath);
							break;
						}
						case 'pdf': {
							try {
								const html = buildHTML(canvas, 'light', opts);
								const dims = getCanvasDimensions(canvas);
								const pdfBuf = await generatePDF(html, dims.W, dims.H);
								await this.writeBinaryFile(filePath, pdfBuf);
								outputs.push(filePath.split('/').pop() || filePath);
							} catch (e) {
								const msg = e instanceof Error ? e.message : String(e);
								errors.push(`PDF: ${msg}`);
							}
							break;
						}
					}
				} catch (e) {
					const msg = e instanceof Error ? e.message : String(e);
					errors.push(`${fmt}: ${msg}`);
				}
			}

			// Save last formats
			this.settings.lastFormats = [...formats];
			await this.saveSettings();

			// Show notices
			if (outputs.length > 0) {
				new Notice(`Canvas exported: ${outputs.length} file${outputs.length > 1 ? 's' : ''} written\n${outputs.join(', ')}`);
			}
			if (errors.length > 0) {
				new Notice(`Export warnings:\n${errors.join('\n')}`, 8000);
			}
			if (outputs.length === 0 && errors.length === 0) {
				new Notice('No formats selected.');
			}

		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			new Notice(`Export failed: ${msg}`);
		}
	}

	private async writeFile(filePath: string, content: string) {
		const existing = this.app.vault.getAbstractFileByPath(filePath);
		if (existing instanceof TFile) {
			await this.app.vault.modify(existing, content);
		} else if (await this.app.vault.adapter.exists(filePath)) {
			await this.app.vault.adapter.write(filePath, content);
		} else {
			await this.app.vault.create(filePath, content);
		}
	}

	private async writeBinaryFile(filePath: string, content: ArrayBuffer) {
		const existing = this.app.vault.getAbstractFileByPath(filePath);
		if (existing instanceof TFile) {
			await this.app.vault.modifyBinary(existing, content);
		} else if (await this.app.vault.adapter.exists(filePath)) {
			await this.app.vault.adapter.writeBinary(filePath, content);
		} else {
			await this.app.vault.createBinary(filePath, content);
		}
	}

	private promptOverwrite(filePath: string, numberedPath: string): Promise<OverwriteChoice> {
		return new Promise((resolve) => {
			let resolved = false;
			new OverwriteModal(this, filePath, numberedPath, (choice) => {
				if (!resolved) {
					resolved = true;
					resolve(choice);
				}
			}).open();
		});
	}

	private async getNumberedPath(filePath: string): Promise<string> {
		const lastSlash = filePath.lastIndexOf('/');
		const dir = lastSlash >= 0 ? filePath.substring(0, lastSlash + 1) : '';
		const filename = lastSlash >= 0 ? filePath.substring(lastSlash + 1) : filePath;

		// Handle compound extensions like .excalidraw.md
		let name: string, ext: string;
		const excalMatch = filename.match(/^(.+)(\.excalidraw\.md)$/);
		if (excalMatch) {
			name = excalMatch[1];
			ext = excalMatch[2];
		} else {
			const dotIdx = filename.lastIndexOf('.');
			name = dotIdx >= 0 ? filename.substring(0, dotIdx) : filename;
			ext = dotIdx >= 0 ? filename.substring(dotIdx) : '';
		}

		let n = 1;
		let candidate = `${dir}${name} ${n}${ext}`;
		while (await this.app.vault.adapter.exists(candidate)) {
			n++;
			candidate = `${dir}${name} ${n}${ext}`;
		}
		return candidate;
	}

	private getOutputPath(dir: string, baseName: string, fmt: ExportFormat, allFormats: ExportFormat[]): string {
		const prefix = dir ? dir + '/' : '';
		switch (fmt) {
			case 'html-light':
				return `${prefix}${baseName}.html`;
			case 'html-dark':
				// Only add "(dark)" suffix if light is also being generated
				if (allFormats.includes('html-light')) {
					return `${prefix}${baseName} (dark).html`;
				}
				return `${prefix}${baseName}.html`;
			case 'excalidraw':
				return `${prefix}${baseName}.excalidraw`;
			case 'pdf':
				return `${prefix}${baseName}.pdf`;
			case 'mermaid':
				return `${prefix}${baseName}.mmd`;
			case 'd2':
				return `${prefix}${baseName}.d2`;
		}
	}
}
