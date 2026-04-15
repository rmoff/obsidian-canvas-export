import { Modal, Setting, ButtonComponent } from 'obsidian';
import type CanvasExportPlugin from '../main';
import { VALID_FORMATS, FORMAT_LABELS, type ExportFormat } from './settings';

export class ExportModal extends Modal {
	plugin: CanvasExportPlugin;
	selectedFormats: Set<ExportFormat>;
	groupTitleSize: number;
	outputSubfolder: string;
	onExport: (formats: ExportFormat[], groupTitleSize: number, subfolder: string) => void;

	constructor(
		plugin: CanvasExportPlugin,
		onExport: (formats: ExportFormat[], groupTitleSize: number, subfolder: string) => void,
	) {
		super(plugin.app);
		this.plugin = plugin;
		this.onExport = onExport;

		// Use lastFormats if available, otherwise fall back to defaults
		const initial = this.plugin.settings.lastFormats.length > 0
			? this.plugin.settings.lastFormats
			: this.plugin.settings.defaultFormats;
		this.selectedFormats = new Set(initial);
		this.groupTitleSize = this.plugin.settings.groupTitleSize;
		this.outputSubfolder = this.plugin.settings.outputSubfolder;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('canvas-export-modal');

		contentEl.createEl('h2', { text: 'Export Canvas' });

		// Format checkboxes
		contentEl.createEl('h3', { text: 'Formats' });
		const formatGrid = contentEl.createDiv({ cls: 'format-grid' });

		for (const fmt of VALID_FORMATS) {
			const label = formatGrid.createEl('label');
			const checkbox = label.createEl('input', { type: 'checkbox' });
			checkbox.checked = this.selectedFormats.has(fmt);
			checkbox.addEventListener('change', () => {
				if (checkbox.checked) {
					this.selectedFormats.add(fmt);
				} else {
					this.selectedFormats.delete(fmt);
				}
			});
			label.appendText(FORMAT_LABELS[fmt]);
		}

		// Group title size
		const sizeRow = contentEl.createDiv({ cls: 'setting-row' });
		sizeRow.createEl('label', { text: 'Group title size' });
		const sizeInput = sizeRow.createEl('input', { type: 'number' });
		sizeInput.value = String(this.groupTitleSize);
		sizeInput.min = '50';
		sizeInput.max = '500';
		sizeRow.createEl('span', { text: '%' });
		sizeInput.addEventListener('change', () => {
			const val = parseInt(sizeInput.value);
			if (!isNaN(val) && val > 0) this.groupTitleSize = val;
		});

		// Output location
		contentEl.createEl('h3', { text: 'Output folder' });
		const outputDiv = contentEl.createDiv({ cls: 'output-options' });

		const sameLabel = outputDiv.createEl('label');
		const sameRadio = sameLabel.createEl('input', { type: 'radio' });
		sameRadio.name = 'output-location';
		sameRadio.checked = !this.outputSubfolder;
		sameLabel.appendText('Same as canvas file');

		const subLabel = outputDiv.createEl('label');
		const subRadio = subLabel.createEl('input', { type: 'radio' });
		subRadio.name = 'output-location';
		subRadio.checked = !!this.outputSubfolder;
		subLabel.appendText('Subfolder:');

		const subInput = outputDiv.createEl('input', {
			cls: 'subfolder-input',
			type: 'text',
			placeholder: 'exports',
		});
		subInput.value = this.outputSubfolder;

		sameRadio.addEventListener('change', () => {
			if (sameRadio.checked) this.outputSubfolder = '';
		});
		subRadio.addEventListener('change', () => {
			if (subRadio.checked) this.outputSubfolder = subInput.value || 'exports';
		});
		subInput.addEventListener('input', () => {
			if (subRadio.checked) this.outputSubfolder = subInput.value;
		});
		subInput.addEventListener('focus', () => {
			subRadio.checked = true;
			this.outputSubfolder = subInput.value || 'exports';
		});

		// Export button
		const btnContainer = contentEl.createDiv({ cls: 'export-btn-container' });
		const exportBtn = new ButtonComponent(btnContainer);
		exportBtn.setButtonText('Export');
		exportBtn.setCta();
		exportBtn.onClick(() => {
			const formats = Array.from(this.selectedFormats);
			if (formats.length === 0) {
				return; // Nothing selected
			}
			this.close();
			this.onExport(formats, this.groupTitleSize, this.outputSubfolder);
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}
