import { setIcon, TFile } from "obsidian";
import {
	DashboardModifiedFile,
	getDashboardLastModifiedFiles,
} from "views/data/DashboardVaultData";
import { formatRelativeTime } from "views/formatters/DashboardFormatters";

export function renderVaultInsightsCard(
	card: HTMLElement,
	mostActiveFolder: string,
	markdownFiles: TFile[]
): void {
	const modifiedFiles = getDashboardLastModifiedFiles(markdownFiles);
	const latestFile = modifiedFiles[0];
	const folderName = mostActiveFolder.toLowerCase().includes("nothing but wind")
		? "No folder found"
		: `/${mostActiveFolder}`;

	card.empty();
	const title = card.createDiv({
		cls: "dynamic-vault-insights-title",
	});
	const titleIcon = title.createSpan({
		cls: "dynamic-vault-insights-title-icon",
	});
	setIcon(titleIcon, "folder");
	title.createSpan({ text: "Vault insights" });

	const content = card.createDiv({
		cls: "dynamic-vault-insights-content",
	});
	const folderSection = content.createDiv({
		cls: "dynamic-vault-insights-section",
	});
	folderSection.createDiv({
		cls: "dynamic-vault-insights-label",
		text: "Most active folder",
	});
	folderSection.createDiv({
		cls: "dynamic-vault-insights-folder",
		text: folderName,
		attr: { title: folderName },
	});

	const latestSection = content.createDiv({
		cls: "dynamic-vault-insights-section",
	});
	latestSection.createDiv({
		cls: "dynamic-vault-insights-label",
		text: "Last modified file",
	});
	renderVaultInsightFile(latestSection, latestFile);

	const filesSection = content.createDiv({
		cls: "dynamic-vault-insights-section dynamic-vault-insights-section--files",
	});
	filesSection.createDiv({
		cls: "dynamic-vault-insights-label",
		text: "Last modified files",
	});
	for (const file of modifiedFiles) {
		renderVaultInsightFile(filesSection, file);
	}

	if (modifiedFiles.length === 0) {
		filesSection.createDiv({
			cls: "dynamic-vault-insights-empty",
			text: "No modified files",
		});
	}

	const button = card.createEl("button", {
		cls: "dynamic-vault-insights-button",
		text: `View all (${markdownFiles.length.toLocaleString()})`,
	});
	button.type = "button";
	button.setAttribute("aria-disabled", "true");
	const buttonIcon = button.createSpan({
		cls: "dynamic-vault-insights-button-icon",
	});
	setIcon(buttonIcon, "arrow-right");
}

function renderVaultInsightFile(
	parent: HTMLElement,
	file: DashboardModifiedFile | undefined
): void {
	if (!file) {
		parent.createDiv({
			cls: "dynamic-vault-insights-empty",
			text: "No file found",
		});
		return;
	}

	const row = parent.createDiv({
		cls: "dynamic-vault-insights-file",
		attr: { title: file.path },
	});
	row.createSpan({
		cls: "dynamic-vault-insights-file-name",
		text: file.name,
	});
	row.createSpan({
		cls: "dynamic-vault-insights-file-time",
		text: formatRelativeTime(file.timestamp),
	});
}
