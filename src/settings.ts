import { App, PluginSettingTab, Setting } from 'obsidian';
import type CanvasExportPlugin from '../main';

export const VALID_FORMATS = ['html-light', 'html-dark', 'excalidraw', 'pdf', 'mermaid', 'd2'] as const;
export type ExportFormat = typeof VALID_FORMATS[number];

export const FORMAT_LABELS: Record<ExportFormat, string> = {
	'html-light': 'HTML (light)',
	'html-dark': 'HTML (dark)',
	'excalidraw': 'Excalidraw',
	'pdf': 'PDF',
	'mermaid': 'Mermaid (.mmd)',
	'd2': 'D2 (.d2)',
};

export interface CanvasExportSettings {
	defaultFormats: ExportFormat[];
	groupTitleSize: number;
	outputSubfolder: string;
	lastFormats: ExportFormat[];
}

export const DEFAULT_SETTINGS: CanvasExportSettings = {
	defaultFormats: ['html-light'],
	groupTitleSize: 150,
	outputSubfolder: '',
	lastFormats: [],
};

export class CanvasExportSettingTab extends PluginSettingTab {
	plugin: CanvasExportPlugin;

	constructor(app: App, plugin: CanvasExportPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName('Export settings').setHeading();

		new Setting(containerEl)
			.setName('Group title size (%)')
			.setDesc('Font size of group labels as a percentage of body text (default: 150)')
			.addText(text => text
				.setPlaceholder('150')
				.setValue(String(this.plugin.settings.groupTitleSize))
				.onChange(async (value) => {
					const num = parseInt(value);
					if (!isNaN(num) && num > 0) {
						this.plugin.settings.groupTitleSize = num;
						await this.plugin.saveSettings();
					}
				}));

		new Setting(containerEl)
			.setName('Output subfolder')
			.setDesc('Leave empty to export alongside the canvas file, or enter a subfolder name.')
			.addText(text => text
				.setPlaceholder('e.g., Exports')
				.setValue(this.plugin.settings.outputSubfolder)
				.onChange(async (value) => {
					this.plugin.settings.outputSubfolder = value.trim();
					await this.plugin.saveSettings();
				}));
	}
}
