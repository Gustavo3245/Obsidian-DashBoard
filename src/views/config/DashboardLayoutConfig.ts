export const DASHBOARD_VIEW_TYPE = "dynamic-dashboard-view";
export const DASHBOARD_ICON_ID = "dynamic-dashboard-crystal";

export type DashboardCardModifier =
	| "summary"
	| "workspace-only"
	| "streak"
	| "tall"
	| "estimated"
	| "daily-average"
	| "total-words"
	| "total-characters"
	| "total-folders"
	| "total-files"
	| "vault-size"
	| "average-words-per-file"
	| "tag-insights"
	| "vault-insights"
	| "file-types"
	| "recent-activity"
	| "top-folders"
	| "last-modified-files"
	| "top-notes";

export type DashboardCardKey =
	| "total-words"
	| "total-folders"
	| "vault-size"
	| "total-characters"
	| "total-files"
	| "average-words-per-file"
	| "estimated"
	| "daily-average"
	| "file-types"
	| "tag-insights"
	| "vault-insights"
	| "recent-activity"
	| "streak"
	| "top-folders"
	| "top-notes";

export interface DashboardCardDefinition {
	readonly key?: DashboardCardKey;
	readonly modifiers: readonly DashboardCardModifier[];
}

export type DashboardCardElements = Partial<Record<DashboardCardKey, HTMLElement>>;

export const DASHBOARD_CARD_LAYOUT: readonly DashboardCardDefinition[] = [
	{ key: "total-words", modifiers: ["summary", "total-words"] },
	{ key: "total-folders", modifiers: ["summary", "total-folders"] },
	{ key: "vault-size", modifiers: ["summary", "vault-size"] },
	{ key: "total-characters", modifiers: ["summary", "tall", "total-characters"] },
	{ key: "total-files", modifiers: ["summary", "tall", "total-files"] },
	{ key: "average-words-per-file", modifiers: ["summary", "average-words-per-file"] },
	{ key: "estimated", modifiers: ["estimated"] },
	{ key: "daily-average", modifiers: ["tall", "daily-average"] },
	{ key: "file-types", modifiers: ["file-types"] },
	{ key: "tag-insights", modifiers: ["tag-insights"] },
	{ key: "vault-insights", modifiers: ["workspace-only", "vault-insights"] },
	{ key: "recent-activity", modifiers: ["recent-activity"] },
	{ key: "streak", modifiers: ["streak"] },
	{ key: "top-folders", modifiers: ["workspace-only", "top-folders"] },
	{ modifiers: ["workspace-only", "last-modified-files"] },
	{ key: "top-notes", modifiers: ["workspace-only", "top-notes"] },
];

export const FILE_TYPE_COLORS = [
	"var(--color-purple)",
	"var(--color-blue)",
	"var(--color-green)",
	"var(--color-yellow)",
] as const;

export const TOP_FOLDER_COLORS = [
	"var(--color-purple)",
	"var(--color-blue)",
	"var(--color-green)",
	"var(--color-yellow)",
	"var(--color-orange)",
] as const;

export const ESTIMATED_TIME_PROGRESS_SEGMENTS = 20;

export const FILE_TYPE_LABELS = {
	markdown: "Markdown",
	canvas: "Canvas",
	excalidraw: "Excalidraw",
	other: "Other",
} as const;
