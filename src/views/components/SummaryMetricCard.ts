import { setIcon } from "obsidian";
import { DailyMetrics } from "models/DailyMetrics";
import { VaultMetrics } from "models/VaultMetrics";
import { getDashboardDailyAverageWords } from "views/data/DashboardActivityData";
import {
	formatStorageSize,
	formatSummaryRatio,
	formatTrendPercentage,
} from "views/formatters/DashboardFormatters";

export type SummaryMetricModifier =
	| "words"
	| "characters"
	| "folders"
	| "files"
	| "vault-size"
	| "average-words-per-file";

export interface SummaryMetricFooter {
	modifier: SummaryMetricModifier;
	iconName?: string;
	text?: string;
	comparisonText?: string;
	changePercentage?: number;
}

export function renderTotalWordsCard(
	card: HTMLElement,
	vaultMetrics: VaultMetrics
): void {
	const totalWords = vaultMetrics.volume.snapshot.totalWords;
	const totalSentences = vaultMetrics.volume.snapshot.totalSentences;
	const wordsPerSentence = totalSentences > 0
		? totalWords / totalSentences
		: 0;
	renderSummaryMetricCard(
		card,
		"Words",
		totalWords,
		"pen-line",
		"words",
		{
			iconName: "text",
			modifier: "words",
			text: `${formatSummaryRatio(wordsPerSentence)} words / sentence`,
		}
	);
}

export function renderTotalCharactersCard(
	card: HTMLElement,
	vaultMetrics: VaultMetrics
): void {
	const totalCharacters = vaultMetrics.volume.snapshot.totalCharacters;
	const totalWords = vaultMetrics.volume.snapshot.totalWords;
	const charactersPerWord = totalWords > 0
		? totalCharacters / totalWords
		: 0;
	renderSummaryMetricCard(
		card,
		"Characters",
		totalCharacters,
		"case-sensitive",
		"characters",
		{
			iconName: "languages",
			modifier: "characters",
			text: `${charactersPerWord.toFixed(1)} chars / word`,
		}
	);
}

export function renderTotalFoldersCard(
	card: HTMLElement,
	vaultMetrics: VaultMetrics
): void {
	const totalFolders = vaultMetrics.volume.totalFolders;
	const totalMarkdownFiles = vaultMetrics.volume.totalMarkdownFiles;
	const notesPerFolder = totalFolders > 0
		? totalMarkdownFiles / totalFolders
		: 0;
	renderSummaryMetricCard(
		card,
		"Folders",
		totalFolders,
		"folder",
		"folders",
		{
			iconName: "file-text",
			modifier: "folders",
			text: `${formatSummaryRatio(notesPerFolder)} notes / folder`,
		}
	);
}

export function renderTotalFilesCard(
	card: HTMLElement,
	vaultMetrics: VaultMetrics
): void {
	const totalFiles = vaultMetrics.volume.totalFiles;
	const totalFolders = vaultMetrics.volume.totalFolders;
	const filesPerFolder = totalFolders > 0
		? totalFiles / totalFolders
		: 0;
	renderSummaryMetricCard(
		card,
		"Files",
		totalFiles,
		"file-text",
		"files",
		{
			iconName: "folder",
			modifier: "files",
			text: `${formatSummaryRatio(filesPerFolder)} files / folder`,
		}
	);
}

export function renderVaultSizeCard(
	card: HTMLElement,
	vaultMetrics: VaultMetrics
): void {
	const volume = vaultMetrics.volume;
	const averageSizePerFile = volume.totalFiles > 0
		? volume.totalVaultSize / volume.totalFiles
		: 0;
	renderSummaryMetricCard(
		card,
		"Vault size",
		formatStorageSize(volume.totalVaultSize, 2),
		"database",
		"vault-size",
		{
			iconName: "file",
			modifier: "vault-size",
			text: `${formatStorageSize(averageSizePerFile, 1)} / file`,
		}
	);
}

export function renderAverageWordsPerFileCard(
	card: HTMLElement,
	vaultMetrics: VaultMetrics,
	dailyHistory: Record<string, DailyMetrics>
): void {
	const averageWordsPerFile = Math.max(
		0,
		vaultMetrics.volume.averageWordsPerFile
	);
	const writingTrend = getDashboardDailyAverageWords(
		dailyHistory
	).changePercentage;
	renderSummaryMetricCard(
		card,
		"Words per file",
		averageWordsPerFile.toLocaleString("en-US", {
			maximumFractionDigits: 2,
		}),
		"trending-up",
		"average-words-per-file",
		{
			modifier: "average-words-per-file",
			comparisonText: "vs prev. 30 days",
			changePercentage: writingTrend,
		}
	);
}

export function renderSummaryMetricCard(
	card: HTMLElement,
	label: string,
	value: number | string,
	iconName: string,
	iconModifier: SummaryMetricModifier,
	footer?: SummaryMetricFooter
): void {
	const normalizedValue = typeof value === "number"
		? Math.max(0, value).toLocaleString("en-US")
		: value;

	card.empty();
	const content = card.createDiv({
		cls: "dynamic-summary-metric",
	});
	const title = content.createDiv({
		cls: "dynamic-summary-metric-title",
	});
	const icon = title.createSpan({
		cls: `dynamic-summary-metric-icon dynamic-summary-metric-icon--${iconModifier}`,
	});
	setIcon(icon, iconName);
	title.createSpan({ text: label });
	content.createDiv({
		cls: "dynamic-summary-metric-value",
		text: normalizedValue,
	});
	if (footer) {
		const changeDirection = footer.changePercentage !== undefined
			? footer.changePercentage > 0
				? "positive"
				: footer.changePercentage < 0 ? "negative" : "neutral"
			: null;
		const footerElement = content.createDiv({
			cls: [
				"dynamic-summary-metric-footer",
				`dynamic-summary-metric-footer--${footer.modifier}`,
				changeDirection
					? `dynamic-summary-metric-footer--${changeDirection}`
					: "",
			].filter(Boolean).join(" "),
		});
		if (footer.iconName && footer.text) {
			const footerIcon = footerElement.createSpan({
				cls: "dynamic-summary-metric-footer-icon",
			});
			setIcon(footerIcon, footer.iconName);
			footerElement.createSpan({
				cls: "dynamic-summary-metric-footer-text",
				text: footer.text,
			});
		} else if (
			footer.comparisonText
			&& footer.changePercentage !== undefined
		) {
			footerElement.createSpan({
				cls: "dynamic-summary-metric-footer-comparison",
				text: footer.comparisonText,
			});
			footerElement.createSpan({
				cls: "dynamic-summary-metric-footer-trend",
				text: formatTrendPercentage(footer.changePercentage),
			});
		}
	}
	content.setAttribute(
		"aria-label",
		`${label}: ${normalizedValue}${footer?.text ? `, ${footer.text}` : ""}`
	);
}
