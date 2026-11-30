import { setIcon } from "obsidian";
import { VaultMetrics } from "models/VaultMetrics";

export function renderTagInsightsCard(
	card: HTMLElement,
	appears: VaultMetrics["appears"]
): void {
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
