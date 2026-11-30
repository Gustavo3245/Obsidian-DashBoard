import { setIcon, TFile } from "obsidian";
import { getDashboardRecentActivities } from "views/data/DashboardActivityData";
import { formatRelativeTime } from "views/formatters/DashboardFormatters";

export function renderRecentActivityCard(
	card: HTMLElement,
	markdownFiles: TFile[]
): void {
	const activities = getDashboardRecentActivities(markdownFiles);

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
		setIcon(
			icon,
			activity.type === "created" ? "file-plus-2" : "file-pen-line"
		);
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
