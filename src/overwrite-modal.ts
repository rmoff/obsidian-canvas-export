import { Modal, ButtonComponent } from 'obsidian';
import type CanvasExportPlugin from '../main';

export type OverwriteChoice = 'overwrite' | 'rename' | 'skip';

export class OverwriteModal extends Modal {
	private resolve: (value: OverwriteChoice) => void;
	private filePath: string;
	private newPath: string;

	constructor(plugin: CanvasExportPlugin, filePath: string, newPath: string, resolve: (value: OverwriteChoice) => void) {
		super(plugin.app);
		this.filePath = filePath;
		this.newPath = newPath;
		this.resolve = resolve;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl('h3', { text: 'File already exists' });
		contentEl.createEl('p', { text: this.filePath.split('/').pop() || this.filePath });

		const btnRow = contentEl.createDiv({ cls: 'canvas-export-overwrite-buttons' });
		btnRow.style.display = 'flex';
		btnRow.style.gap = '8px';
		btnRow.style.justifyContent = 'flex-end';
		btnRow.style.marginTop = '16px';

		new ButtonComponent(btnRow)
			.setButtonText('Overwrite')
			.setCta()
			.onClick(() => { this.close(); this.resolve('overwrite'); });

		new ButtonComponent(btnRow)
			.setButtonText(`Save as ${this.newPath.split('/').pop()}`)
			.onClick(() => { this.close(); this.resolve('rename'); });

		new ButtonComponent(btnRow)
			.setButtonText('Skip')
			.onClick(() => { this.close(); this.resolve('skip'); });
	}

	onClose() {
		this.contentEl.empty();
		// If closed without choosing (e.g. Escape), treat as skip
		this.resolve('skip');
	}
}
