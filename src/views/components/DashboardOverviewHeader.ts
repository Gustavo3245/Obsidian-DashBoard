import { setIcon } from "obsidian";
import { DASHBOARD_ICON_ID } from "views/config/DashboardLayoutConfig";

export function renderDashboardOverviewHeader(parent: HTMLElement): void {
	const overview = parent.createDiv({ cls: "dynamic-dashboard-overview" });
	const overviewCopy = overview.createDiv({
		cls: "dynamic-dashboard-overview-copy",
	});
	const overviewTitle = overviewCopy.createSpan({
		cls: "dynamic-dashboard-overview-title",
	});
	setIcon(overviewTitle.createSpan(), DASHBOARD_ICON_ID);
	overviewTitle.appendText("Overview");
	overviewCopy.createSpan({
		cls: "dynamic-dashboard-overview-subtitle",
		text: "Explore statistics and insights about your vault.",
	});
	overview.createSpan({
		cls: "dynamic-dashboard-overview-range",
		text: "All time",
	});
}
