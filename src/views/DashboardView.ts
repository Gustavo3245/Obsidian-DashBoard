import {
	ItemView,
	setIcon,
	WorkspaceItem,
	WorkspaceLeaf,
	WorkspaceSidedock,
} from "obsidian";
import { StateManager } from "state/StateManager";
import { renderDailyAverageWordsCard } from "views/components/DailyAverageWordsCard";
import { renderDashboardOverviewHeader } from "views/components/DashboardOverviewHeader";
import { renderEstimatedTimeCard } from "views/components/EstimatedTimeCard";
import {
	renderAverageWordsPerFileCard,
	renderTotalCharactersCard,
	renderTotalFilesCard,
	renderTotalFoldersCard,
	renderTotalWordsCard,
	renderVaultSizeCard,
} from "views/components/SummaryMetricCard";
import { renderWritingStreakCard } from "views/components/WritingStreakCard";
import {
	DASHBOARD_CARD_LAYOUT,
	DASHBOARD_ICON_ID,
	DASHBOARD_VIEW_TYPE,
	DashboardCardElements,
	DashboardCardModifier,
	FILE_TYPE_COLORS,
	FILE_TYPE_LABELS,
	TOP_FOLDER_COLORS,
} from "views/config/DashboardLayoutConfig";
import { openDashboardView } from "views/controllers/DashboardViewLauncher";
import { getDashboardRecentActivities } from "views/data/DashboardActivityData";
import {
	getDashboardFileTypes,
	getDashboardLastModifiedFiles,
	getDashboardTopFolders,
	getDashboardTopNotes,
} from "views/data/DashboardVaultData";
import {
	formatRelativeTime,
	getPaletteColor,
} from "views/formatters/DashboardFormatters";

export { DASHBOARD_ICON_ID, DASHBOARD_VIEW_TYPE, openDashboardView };

export class DashboardView extends ItemView {
	private cards: DashboardCardElements = {};
	private dailyAverageResizeObserver: ResizeObserver | null = null;
	private streakResizeObserver: ResizeObserver | null = null;
	private unsubscribeState: (() => void) | null = null;
	private presentationRefreshTimer: number | null = null;

	constructor(leaf: WorkspaceLeaf, private stateManager: StateManager) {
		super(leaf);
		this.navigation = false;
	}

	getViewType(): string {
		return DASHBOARD_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Dynamic dashboard";
	}

	getIcon(): string {
		return DASHBOARD_ICON_ID;
	}

	protected async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.containerEl.addClass("dynamic-dashboard-container");
		this.contentEl.addClass("dynamic-dashboard-view");
		this.updateLayoutMode();
		this.renderLayout();
		this.unsubscribeState = this.stateManager.subscribe(() => this.renderStateMetrics());
		this.registerPresentationEvents();
		this.registerEvent(
			this.app.workspace.on("layout-change", () => this.updateLayoutMode())
		);
		const dailyAverageCard = this.cards["daily-average"];
		if (dailyAverageCard) {
			this.dailyAverageResizeObserver = new ResizeObserver(() => {
				const card = this.cards["daily-average"];
				if (card) {
					renderDailyAverageWordsCard(
						card,
						this.stateManager.getDailyMetricsState()
					);
				}
			});
			this.dailyAverageResizeObserver.observe(dailyAverageCard);
		}
		const streakCard = this.cards.streak;
		if (streakCard) {
			this.streakResizeObserver = new ResizeObserver(() => {
				const card = this.cards.streak;
				if (card) {
					renderWritingStreakCard(
						card,
						this.stateManager.getVaultMetricsState().streak.streakCount,
						this.stateManager.getDailyMetricsState(),
						this.containerEl.hasClass("dynamic-dashboard-container--workspace")
					);
				}
			});
			this.streakResizeObserver.observe(streakCard);
		}
		this.renderStateMetrics();
		this.renderFileTypes();
		this.renderRecentActivity();
		this.renderTopFolders();
	}

	private renderStateMetrics(): void {
		const vaultMetrics = this.stateManager.getVaultMetricsState();
		const dailyHistory = this.stateManager.getDailyMetricsState();
		if (this.cards["daily-average"]) {
			renderDailyAverageWordsCard(this.cards["daily-average"], dailyHistory);
		}
		if (this.cards.estimated) {
			renderEstimatedTimeCard(this.cards.estimated, vaultMetrics.estimates);
		}
		if (this.cards["total-characters"]) {
			renderTotalCharactersCard(this.cards["total-characters"], vaultMetrics);
		}
		if (this.cards["total-files"]) {
			renderTotalFilesCard(this.cards["total-files"], vaultMetrics);
		}
		if (this.cards["total-folders"]) {
			renderTotalFoldersCard(this.cards["total-folders"], vaultMetrics);
		}
		if (this.cards["total-words"]) {
			renderTotalWordsCard(this.cards["total-words"], vaultMetrics);
		}
		if (this.cards["vault-size"]) {
			renderVaultSizeCard(this.cards["vault-size"], vaultMetrics);
		}
		if (this.cards["average-words-per-file"]) {
			renderAverageWordsPerFileCard(
				this.cards["average-words-per-file"],
				vaultMetrics,
				dailyHistory
			);
		}
		if (this.cards.streak) {
			renderWritingStreakCard(
				this.cards.streak,
				vaultMetrics.streak.streakCount,
				dailyHistory,
				this.containerEl.hasClass("dynamic-dashboard-container--workspace")
			);
		}
		this.renderTagInsights();
		this.renderVaultInsights();
		this.renderTopNotes();
	}

	protected async onClose(): Promise<void> {
		this.unsubscribeState?.();
		this.unsubscribeState = null;
		this.dailyAverageResizeObserver?.disconnect();
		this.dailyAverageResizeObserver = null;
		this.streakResizeObserver?.disconnect();
		this.streakResizeObserver = null;
		if (this.presentationRefreshTimer !== null) {
			window.clearTimeout(this.presentationRefreshTimer);
			this.presentationRefreshTimer = null;
		}
		this.cards = {};
		this.containerEl.removeClass("dynamic-dashboard-container");
		this.containerEl.removeClass("dynamic-dashboard-container--workspace");
		this.contentEl.removeClass("dynamic-dashboard-view");
		this.contentEl.empty();
	}

	onResize(): void {
		super.onResize();
		this.updateLayoutMode();
	}

	private updateLayoutMode(): void {
		if (!this.containerEl.hasClass("dynamic-dashboard-container")) {
			return;
		}

		const isWorkspace = !this.isInsideSidedock();
		const wasWorkspace = this.containerEl.hasClass(
			"dynamic-dashboard-container--workspace"
		);

		if (isWorkspace === wasWorkspace) {
			return;
		}

		this.containerEl.toggleClass(
			"dynamic-dashboard-container--workspace",
			isWorkspace
		);
		if (this.cards["daily-average"]) {
			renderDailyAverageWordsCard(
				this.cards["daily-average"],
				this.stateManager.getDailyMetricsState()
			);
		}
		if (this.cards.streak) {
			renderWritingStreakCard(
				this.cards.streak,
				this.stateManager.getVaultMetricsState().streak.streakCount,
				this.stateManager.getDailyMetricsState(),
				isWorkspace
			);
		}
	}

	private isInsideSidedock(): boolean {
		let item: WorkspaceItem | null = this.leaf.parent;

		for (let depth = 0; item && depth < 10; depth++) {
			if (item instanceof WorkspaceSidedock) {
				return true;
			}

			const parent: WorkspaceItem | null = item.parent ?? null;
			if (parent === item) {
				break;
			}
			item = parent;
		}

		return false;
	}

	/** Render the cards used by the compact dashboard. */
	private renderLayout(): void {
		const dashboard = this.contentEl.createDiv({
			cls: "dynamic-dashboard-layout",
		});
		renderDashboardOverviewHeader(dashboard);

		this.cards = {};
		for (const definition of DASHBOARD_CARD_LAYOUT) {
			const card = this.createCard(dashboard, definition.modifiers);
			if (definition.key) {
				this.cards[definition.key] = card;
			}
		}
	}

	/**
	 * Create one dashboard card from its visual modifiers.
	 */
	private createCard(
		parent: HTMLElement,
		modifiers: readonly DashboardCardModifier[]
	): HTMLElement {
		const modifierClasses = modifiers.map(
			(modifier) => `dynamic-dashboard-card--${modifier}`
		);

		return parent.createDiv({
			cls: ["dynamic-dashboard-card", ...modifierClasses].join(" "),
		});
	}

	private registerPresentationEvents(): void {
		const refreshFiles = () => {
			this.renderFileTypes();
			this.renderTopFolders();
			this.schedulePresentationRefresh();
		};
		this.registerEvent(
			this.app.vault.on("create", refreshFiles)
		);
		this.registerEvent(
			this.app.vault.on("delete", refreshFiles)
		);
		this.registerEvent(
			this.app.vault.on("rename", refreshFiles)
		);
		this.registerEvent(
			this.app.vault.on("modify", () => this.schedulePresentationRefresh())
		);
	}

	private schedulePresentationRefresh(): void {
		if (this.presentationRefreshTimer !== null) {
			window.clearTimeout(this.presentationRefreshTimer);
		}

		this.presentationRefreshTimer = window.setTimeout(() => {
			this.presentationRefreshTimer = null;
			this.renderRecentActivity();
			this.renderVaultInsights();
			this.renderTopNotes();
		}, 150);
	}

	private renderRecentActivity(): void {
		const card = this.cards["recent-activity"];
		if (!card) {
			return;
		}

		const activities = getDashboardRecentActivities(this.app.vault.getMarkdownFiles());

		card.empty();
		const title = card.createDiv({
			cls: "dynamic-recent-activity-title",
		});
		const titleIcon = title.createSpan({
			cls: "dynamic-recent-activity-title-icon",
		});
		setIcon(titleIcon, "history");
		title.createSpan({ text: "Recent activity" });
		const list = card.createDiv({
			cls: "dynamic-recent-activity-list",
		});

		for (const activity of activities) {
			const item = list.createDiv({
				cls: `dynamic-recent-activity-item dynamic-recent-activity-item--${activity.type}`,
			});
			item.setAttribute(
				"aria-label",
				`${activity.name}: note ${activity.type}, ${formatRelativeTime(activity.timestamp)}`
			);
			item.setAttribute("title", activity.path);
			const icon = item.createSpan({
				cls: "dynamic-recent-activity-icon",
			});
			setIcon(icon, activity.type === "created" ? "file-plus-2" : "file-pen-line");
			const content = item.createDiv({
				cls: "dynamic-recent-activity-content",
			});
			content.createDiv({
				cls: "dynamic-recent-activity-label",
				text: activity.type === "created" ? "Note created" : "Note edited",
			});
			content.createDiv({
				cls: "dynamic-recent-activity-time",
				text: formatRelativeTime(activity.timestamp),
			});
		}

		if (activities.length === 0) {
			list.createDiv({
				cls: "dynamic-recent-activity-empty",
				text: "No recent activity",
			});
		}

		const button = card.createEl("button", {
			cls: "dynamic-recent-activity-button",
			text: "View all activity",
		});
		button.type = "button";
		button.setAttribute("aria-disabled", "true");
		const buttonIcon = button.createSpan({
			cls: "dynamic-recent-activity-button-icon",
		});
		setIcon(buttonIcon, "arrow-right");
	}

	private renderFileTypes(): void {
		const card = this.cards["file-types"];
		if (!card) {
			return;
		}

		const visibleMetrics = getDashboardFileTypes(this.app.vault.getFiles());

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
			row.setAttribute("aria-label", `${FILE_TYPE_LABELS[metric.type]}: ${metric.percentage.toFixed(1)}%`);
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

	private renderTopFolders(): void {
		const card = this.cards["top-folders"];
		if (!card) {
			return;
		}

		const folders = getDashboardTopFolders(this.app.vault.getFiles());
		const maximumFileCount = folders[0]?.fileCount ?? 0;

		card.empty();
		const title = card.createDiv({
			cls: "dynamic-top-folders-title",
		});
		const titleIcon = title.createSpan({
			cls: "dynamic-top-folders-title-icon",
		});
		setIcon(titleIcon, "folder");
		title.createSpan({ text: "Top folders" });
		title.createSpan({
			cls: "dynamic-top-folders-title-detail",
			text: "(by file count)",
		});

		const list = card.createDiv({
			cls: "dynamic-top-folders-list",
		});

		for (const [index, folder] of folders.entries()) {
			const item = list.createDiv({
				cls: "dynamic-top-folders-item",
			});
			const color = getPaletteColor(TOP_FOLDER_COLORS, index);
			item.style.setProperty("--dynamic-top-folder-color", color);
			item.setAttribute(
				"aria-label",
				`${folder.path}: ${folder.fileCount} files`
			);

			const header = item.createDiv({
				cls: "dynamic-top-folders-item-header",
			});
			const icon = header.createSpan({
				cls: "dynamic-top-folders-item-icon",
			});
			setIcon(icon, "folder");
			header.createSpan({
				cls: "dynamic-top-folders-path",
				text: `/${folder.path}`,
			});
			header.createSpan({
				cls: "dynamic-top-folders-count",
				text: folder.fileCount.toLocaleString(),
			});

			const track = item.createDiv({
				cls: "dynamic-top-folders-track",
			});
			const fill = track.createDiv({
				cls: "dynamic-top-folders-fill",
			});
			fill.style.width = maximumFileCount > 0
				? `${(folder.fileCount / maximumFileCount) * 100}%`
				: "0";
		}

		if (folders.length === 0) {
			list.createDiv({
				cls: "dynamic-top-folders-empty",
				text: "No folders found",
			});
		}

		const button = card.createEl("button", {
			cls: "dynamic-top-folders-button",
			text: "View all folders",
		});
		button.type = "button";
		button.setAttribute("aria-disabled", "true");
		const buttonIcon = button.createSpan({
			cls: "dynamic-top-folders-button-icon",
		});
		setIcon(buttonIcon, "arrow-right");
	}

	private renderTopNotes(): void {
		const card = this.cards["top-notes"];
		if (!card) {
			return;
		}

		const notes = getDashboardTopNotes(this.stateManager.getFilesStats());
		const maximumCharacterCount = notes[0]?.characterCount ?? 0;

		card.empty();
		const title = card.createDiv({
			cls: "dynamic-top-folders-title dynamic-top-notes-title",
		});
		const titleIcon = title.createSpan({
			cls: "dynamic-top-folders-title-icon",
		});
		setIcon(titleIcon, "notebook-pen");
		title.createSpan({ text: "Top notes" });
		title.createSpan({
			cls: "dynamic-top-folders-title-detail",
			text: "(by character count)",
		});

		const list = card.createDiv({
			cls: "dynamic-top-folders-list",
		});

		for (const [index, note] of notes.entries()) {
			const item = list.createDiv({
				cls: "dynamic-top-folders-item",
			});
			const color = getPaletteColor(TOP_FOLDER_COLORS, index);
			item.style.setProperty("--dynamic-top-folder-color", color);
			item.setAttribute(
				"aria-label",
				`${note.name}: ${note.characterCount} characters`
			);
			item.setAttribute("title", note.path);

			const header = item.createDiv({
				cls: "dynamic-top-folders-item-header",
			});
			const icon = header.createSpan({
				cls: "dynamic-top-folders-item-icon",
			});
			setIcon(icon, "file-text");
			header.createSpan({
				cls: "dynamic-top-folders-path",
				text: note.name,
			});
			header.createSpan({
				cls: "dynamic-top-folders-count",
				text: note.characterCount.toLocaleString(),
			});

			const track = item.createDiv({
				cls: "dynamic-top-folders-track",
			});
			const fill = track.createDiv({
				cls: "dynamic-top-folders-fill",
			});
			fill.style.width = maximumCharacterCount > 0
				? `${(note.characterCount / maximumCharacterCount) * 100}%`
				: "0";
		}

		if (notes.length === 0) {
			list.createDiv({
				cls: "dynamic-top-folders-empty",
				text: "No notes found",
			});
		}

		const button = card.createEl("button", {
			cls: "dynamic-top-folders-button",
			text: "View all notes",
		});
		button.type = "button";
		button.setAttribute("aria-disabled", "true");
		const buttonIcon = button.createSpan({
			cls: "dynamic-top-folders-button-icon",
		});
		setIcon(buttonIcon, "arrow-right");
	}

	private renderVaultInsights(): void {
		const card = this.cards["vault-insights"];
		if (!card) {
			return;
		}

		const markdownFiles = this.app.vault.getMarkdownFiles();
		const modifiedFiles = getDashboardLastModifiedFiles(markdownFiles);
		const latestFile = modifiedFiles[0];
		const mostActiveFolder = this.stateManager
			.getVaultMetricsState().appears.mostActiveFolder;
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
		this.renderVaultInsightFile(latestSection, latestFile);

		const filesSection = content.createDiv({
			cls: "dynamic-vault-insights-section dynamic-vault-insights-section--files",
		});
		filesSection.createDiv({
			cls: "dynamic-vault-insights-label",
			text: "Last modified files",
		});
		for (const file of modifiedFiles) {
			this.renderVaultInsightFile(filesSection, file);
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

	private renderVaultInsightFile(
		parent: HTMLElement,
		file: ReturnType<typeof getDashboardLastModifiedFiles>[number] | undefined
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

	private renderTagInsights(): void {
		const card = this.cards["tag-insights"];
		if (!card) {
			return;
		}

		const appears = this.stateManager.getVaultMetricsState().appears;
		const insights = [
			{
				label: "Most used tag",
				metric: appears.mostAppearsTag,
				color: "var(--color-purple)",
				compactOnly: false,
			},
			{
				label: "Most used frontmatter tag",
				metric: appears.mostAppearsTagInFrontMatter,
				color: "var(--color-blue)",
				compactOnly: false,
			},
			{
				label: "Least used tag",
				metric: appears.minorAppearsTag,
				color: "var(--color-green)",
				compactOnly: false,
			},
			{
				label: "Total unique tags",
				metric: { name: "Unique", count: appears.totalUniqueTags },
				color: "var(--color-yellow)",
				compactOnly: true,
			},
		] as const;

		card.empty();
		const title = card.createDiv({
			cls: "dynamic-tag-insights-title",
		});
		const titleIcon = title.createSpan({
			cls: "dynamic-tag-insights-title-icon",
		});
		setIcon(titleIcon, "tag");
		title.createSpan({ text: "Tag insights" });

		const list = card.createEl("ol", {
			cls: "dynamic-tag-insights-list",
		});

		for (const insight of insights) {
			const metric = typeof insight.metric === "string"
				? { name: "No tags", count: 0 }
				: insight.metric;
			const item = list.createEl("li", {
				cls: [
					"dynamic-tag-insights-item",
					insight.compactOnly
						? "dynamic-tag-insights-item--compact-total"
						: "",
				].filter(Boolean).join(" "),
			});
			item.style.setProperty("--dynamic-tag-insight-color", insight.color);
			item.createDiv({
				cls: "dynamic-tag-insights-label",
				text: insight.label,
			});
			const value = item.createDiv({
				cls: "dynamic-tag-insights-value",
			});
			value.createSpan({
				cls: "dynamic-tag-insights-badge",
				text: metric.name,
			});
			value.createSpan({
				cls: "dynamic-tag-insights-count",
				text: metric.count.toLocaleString(),
			});
			item.setAttribute(
				"aria-label",
				`${insight.label}: ${metric.name}, ${metric.count}`
			);
		}

		const uniqueTags = card.createDiv({
			cls: "dynamic-tag-insights-total",
		});
		const uniqueTagsLabel = uniqueTags.createDiv({
			cls: "dynamic-tag-insights-total-label",
		});
		const uniqueTagsIcon = uniqueTagsLabel.createSpan({
			cls: "dynamic-tag-insights-total-icon",
		});
		setIcon(uniqueTagsIcon, "tags");
		uniqueTagsLabel.createSpan({ text: "Total unique tags" });
		uniqueTags.createDiv({
			cls: "dynamic-tag-insights-total-value",
			text: appears.totalUniqueTags.toLocaleString(),
		});
		uniqueTags.setAttribute(
			"aria-label",
			`Total unique tags: ${appears.totalUniqueTags}`
		);
	}
}
