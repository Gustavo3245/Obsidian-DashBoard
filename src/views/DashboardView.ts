import {
	ItemView,
	TFile,
	WorkspaceItem,
	WorkspaceLeaf,
	WorkspaceSidedock,
} from "obsidian";
import { VaultService } from "services/VaultService";
import { StateManager } from "state/StateManager";
import { renderDailyAverageWordsCard } from "views/components/DailyAverageWordsCard";
import { renderDashboardOverviewHeader } from "views/components/DashboardOverviewHeader";
import { renderEstimatedTimeCard } from "views/components/EstimatedTimeCard";
import { renderFileTypesCard } from "views/components/FileTypesCard";
import {
	renderTopFoldersCard,
	renderTopNotesCard,
} from "views/components/RankingListCard";
import { renderRecentActivityCard } from "views/components/RecentActivityCard";
import {
	renderAverageWordsPerFileCard,
	renderTotalCharactersCard,
	renderTotalFilesCard,
	renderTotalFoldersCard,
	renderTotalWordsCard,
	renderVaultSizeCard,
} from "views/components/SummaryMetricCard";
import { renderTagInsightsCard } from "views/components/TagInsightsCard";
import { renderVaultInsightsCard } from "views/components/VaultInsightsCard";
import { renderWritingStreakCard } from "views/components/WritingStreakCard";
import {
	DASHBOARD_CARD_LAYOUT,
	DASHBOARD_ICON_ID,
	DASHBOARD_VIEW_TYPE,
	DashboardCardElements,
	DashboardCardKey,
	DashboardCardModifier,
} from "views/config/DashboardLayoutConfig";
import { openDashboardView } from "views/controllers/DashboardViewLauncher";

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
		this.dailyAverageResizeObserver = this.observeCardResize("daily-average", () => {
			this.withCard("daily-average", (card) =>
				renderDailyAverageWordsCard(card, this.stateManager.getLiveDailyMetricsState())
			);
		});
		this.streakResizeObserver = this.observeCardResize("streak", () => {
			this.withCard("streak", (card) =>
				renderWritingStreakCard(
					card,
					this.stateManager.getLiveVaultMetricsState().streak.streakCount,
					this.stateManager.getLiveDailyMetricsState(),
					this.isWorkspaceMode()
				)
			);
		});
		this.renderStateMetrics();
		const files = this.app.vault.getFiles();
		this.withCard("file-types", (card) => renderFileTypesCard(card, files));
		this.withCard("recent-activity", (card) =>
			renderRecentActivityCard(card, this.getMarkdownNotes())
		);
		this.withCard("top-folders", (card) => renderTopFoldersCard(card, files));
	}

	private renderStateMetrics(): void {
		const vaultMetrics = this.stateManager.getLiveVaultMetricsState();
		const dailyHistory = this.stateManager.getLiveDailyMetricsState();
		this.withCard("daily-average", (card) => renderDailyAverageWordsCard(card, dailyHistory));
		this.withCard("estimated", (card) => renderEstimatedTimeCard(card, vaultMetrics.estimates));
		this.withCard("total-characters", (card) => renderTotalCharactersCard(card, vaultMetrics));
		this.withCard("total-files", (card) => renderTotalFilesCard(card, vaultMetrics));
		this.withCard("total-folders", (card) => renderTotalFoldersCard(card, vaultMetrics));
		this.withCard("total-words", (card) => renderTotalWordsCard(card, vaultMetrics));
		this.withCard("vault-size", (card) => renderVaultSizeCard(card, vaultMetrics));
		this.withCard("average-words-per-file", (card) =>
			renderAverageWordsPerFileCard(card, vaultMetrics, dailyHistory)
		);
		this.withCard("streak", (card) =>
			renderWritingStreakCard(
				card,
				vaultMetrics.streak.streakCount,
				dailyHistory,
				this.isWorkspaceMode()
			)
		);
		this.withCard("tag-insights", (card) => renderTagInsightsCard(card, vaultMetrics.appears));
		this.withCard("vault-insights", (card) =>
			renderVaultInsightsCard(
				card,
				vaultMetrics.appears.mostActiveFolder,
				this.getMarkdownNotes()
			)
		);
		this.withCard("top-notes", (card) =>
			renderTopNotesCard(card, this.stateManager.getLiveFilesStats())
		);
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
		if (isWorkspace === this.isWorkspaceMode()) {
			return;
		}
		this.containerEl.toggleClass("dynamic-dashboard-container--workspace", isWorkspace);
		this.withCard("daily-average", (card) =>
			renderDailyAverageWordsCard(card, this.stateManager.getLiveDailyMetricsState())
		);
		this.withCard("streak", (card) =>
			renderWritingStreakCard(
				card,
				this.stateManager.getLiveVaultMetricsState().streak.streakCount,
				this.stateManager.getLiveDailyMetricsState(),
				isWorkspace
			)
		);
	}

	private isWorkspaceMode(): boolean {
		return this.containerEl.hasClass("dynamic-dashboard-container--workspace");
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
		const dashboard = this.contentEl.createDiv({ cls: "dynamic-dashboard-layout" });
		renderDashboardOverviewHeader(dashboard);
		this.cards = {};
		for (const definition of DASHBOARD_CARD_LAYOUT) {
			const card = this.createCard(dashboard, definition.modifiers);
			if (definition.key) {
				this.cards[definition.key] = card;
			}
		}
	}

	/** Create one dashboard card from its visual modifiers. */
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

	private observeCardResize(
		key: DashboardCardKey,
		callback: () => void
	): ResizeObserver | null {
		const card = this.cards[key];
		if (!card) {
			return null;
		}
		const observer = new ResizeObserver(callback);
		observer.observe(card);
		return observer;
	}

	private withCard(
		key: DashboardCardKey,
		render: (card: HTMLElement) => void
	): void {
		const card = this.cards[key];
		if (card) {
			render(card);
		}
	}

	private registerPresentationEvents(): void {
		const refreshFiles = () => {
			const files = this.app.vault.getFiles();
			this.withCard("file-types", (card) => renderFileTypesCard(card, files));
			this.withCard("top-folders", (card) => renderTopFoldersCard(card, files));
			this.schedulePresentationRefresh();
		};
		this.registerEvent(this.app.vault.on("create", refreshFiles));
		this.registerEvent(this.app.vault.on("delete", refreshFiles));
		this.registerEvent(this.app.vault.on("rename", refreshFiles));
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
			const markdownFiles = this.getMarkdownNotes();
			this.withCard("recent-activity", (card) =>
				renderRecentActivityCard(card, markdownFiles)
			);
			this.withCard("vault-insights", (card) =>
				renderVaultInsightsCard(
					card,
					this.stateManager.getLiveVaultMetricsState().appears.mostActiveFolder,
					markdownFiles
				)
			);
			this.withCard("top-notes", (card) =>
				renderTopNotesCard(card, this.stateManager.getLiveFilesStats())
			);
		}, 150);
	}

	private getMarkdownNotes(): TFile[] {
		return this.app.vault
			.getMarkdownFiles()
			.filter((file) => VaultService.isMarkdownNote(file));
	}
}
