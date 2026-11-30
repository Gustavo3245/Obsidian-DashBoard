import { setIcon, TFile } from "obsidian";
import {
	FILE_TYPE_COLORS,
	FILE_TYPE_LABELS,
} from "views/config/DashboardLayoutConfig";
import { getDashboardFileTypes } from "views/data/DashboardVaultData";
import { getPaletteColor } from "views/formatters/DashboardFormatters";

export function renderFileTypesCard(
	card: HTMLElement,
	files: TFile[]
): void {
	const visibleMetrics = getDashboardFileTypes(files);

	card.empty();
	const title = card.createDiv({
		cls: "dynamic-file-types-title",
	});
	const titleIcon = title.createSpan({ cls: "dynamic-file-types-title-icon" });
	setIcon(titleIcon, "files");
	title.createSpan({ text: "File types" });
	const body = card.createDiv({
		cls: "dynamic-file-types-body",
	});

	for (const [index, metric] of visibleMetrics.entries()) {
		const color = getPaletteColor(FILE_TYPE_COLORS, index);
		const row = body.createDiv({
			cls: "dynamic-file-types-row",
		});
		row.style.setProperty("--dynamic-file-type-color", color);
		row.setAttribute(
			"aria-label",
			`${FILE_TYPE_LABELS[metric.type]}: ${metric.percentage.toFixed(1)}%`
		);
		const icon = row.createSpan({ cls: "dynamic-file-types-icon" });
		setIcon(icon, "file-text");
		const details = row.createDiv({ cls: "dynamic-file-types-details" });
		const header = details.createDiv({ cls: "dynamic-file-types-row-header" });
		header.createSpan({
			cls: "dynamic-file-types-name",
			text: FILE_TYPE_LABELS[metric.type],
		});
		header.createSpan({
			cls: "dynamic-file-types-percentage",
			text: `${metric.percentage.toFixed(1)}%`,
		});
		const track = details.createDiv({ cls: "dynamic-file-types-track" });
		const fill = track.createDiv({ cls: "dynamic-file-types-fill" });
		fill.style.width = `${metric.percentage}%`;
	}
}
