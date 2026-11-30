import { setIcon, TFile } from "obsidian";
import { FileMetrics } from "models/FileMetrics";
import { TOP_FOLDER_COLORS } from "views/config/DashboardLayoutConfig";
import {
	getDashboardTopFolders,
	getDashboardTopNotes,
} from "views/data/DashboardVaultData";
import { getPaletteColor } from "views/formatters/DashboardFormatters";

export interface RankingListItem {
	label: string;
	count: number;
	ariaLabel: string;
	title?: string;
}

export interface RankingListOptions {
	titleExtraClass?: string;
	titleIcon: string;
	titleText: string;
	titleDetail: string;
	itemIcon: string;
	emptyText: string;
	buttonText: string;
	items: RankingListItem[];
}

export function renderTopFoldersCard(
	card: HTMLElement,
	files: TFile[]
): void {
	const folders = getDashboardTopFolders(files);
	renderRankingListCard(card, {
		titleIcon: "folder",
		titleText: "Top folders",
		titleDetail: "(by file count)",
		itemIcon: "folder",
		emptyText: "No folders found",
		buttonText: "View all folders",
		items: folders.map((folder) => ({
			label: `/${folder.path}`,
			count: folder.fileCount,
			ariaLabel: `${folder.path}: ${folder.fileCount} files`,
		})),
	});
}

export function renderTopNotesCard(
	card: HTMLElement,
	files: Iterable<FileMetrics>
): void {
	const notes = getDashboardTopNotes(files);
	renderRankingListCard(card, {
		titleExtraClass: "dynamic-top-notes-title",
		titleIcon: "notebook-pen",
		titleText: "Top notes",
		titleDetail: "(by character count)",
		itemIcon: "file-text",
		emptyText: "No notes found",
		buttonText: "View all notes",
		items: notes.map((note) => ({
			label: note.name,
			count: note.characterCount,
			ariaLabel: `${note.name}: ${note.characterCount} characters`,
			title: note.path,
		})),
	});
}

export function renderRankingListCard(
	card: HTMLElement,
	options: RankingListOptions
): void {
	const maximumCount = options.items[0]?.count ?? 0;

	card.empty();
	const title = card.createDiv({
		cls: [
			"dynamic-top-folders-title",
			options.titleExtraClass ?? "",
		].filter(Boolean).join(" "),
	});
	const titleIcon = title.createSpan({
		cls: "dynamic-top-folders-title-icon",
	});
	setIcon(titleIcon, options.titleIcon);
	title.createSpan({ text: options.titleText });
	title.createSpan({
		cls: "dynamic-top-folders-title-detail",
		text: options.titleDetail,
	});

	const list = card.createDiv({
		cls: "dynamic-top-folders-list",
	});

	for (const [index, entry] of options.items.entries()) {
		const item = list.createDiv({
			cls: "dynamic-top-folders-item",
		});
		const color = getPaletteColor(TOP_FOLDER_COLORS, index);
		item.style.setProperty("--dynamic-top-folder-color", color);
		item.setAttribute("aria-label", entry.ariaLabel);
		if (entry.title !== undefined) {
			item.setAttribute("title", entry.title);
		}

		const header = item.createDiv({
			cls: "dynamic-top-folders-item-header",
		});
		const icon = header.createSpan({
			cls: "dynamic-top-folders-item-icon",
		});
		setIcon(icon, options.itemIcon);
		header.createSpan({
			cls: "dynamic-top-folders-path",
			text: entry.label,
		});
		header.createSpan({
			cls: "dynamic-top-folders-count",
			text: entry.count.toLocaleString(),
		});

		const track = item.createDiv({
			cls: "dynamic-top-folders-track",
		});
		const fill = track.createDiv({
			cls: "dynamic-top-folders-fill",
		});
		fill.style.width = maximumCount > 0
			? `${(entry.count / maximumCount) * 100}%`
			: "0";
	}

	if (options.items.length === 0) {
		list.createDiv({
			cls: "dynamic-top-folders-empty",
			text: options.emptyText,
		});
	}

	const button = card.createEl("button", {
		cls: "dynamic-top-folders-button",
		text: options.buttonText,
	});
	button.type = "button";
	button.setAttribute("aria-disabled", "true");
	const buttonIcon = button.createSpan({
		cls: "dynamic-top-folders-button-icon",
	});
	setIcon(buttonIcon, "arrow-right");
}
