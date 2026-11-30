import { setIcon } from "obsidian";
import { VaultMetrics } from "models/VaultMetrics";
import { ESTIMATED_TIME_PROGRESS_SEGMENTS } from "views/config/DashboardLayoutConfig";
import {
	formatEstimatedTime,
	getEstimatedTimeSeconds,
} from "views/formatters/DashboardFormatters";

export function renderEstimatedTimeCard(
	card: HTMLElement,
	estimates: VaultMetrics["estimates"]
): void {
	const readingTime = formatEstimatedTime(estimates.estimatedReadingTime);
	const speakingTime = formatEstimatedTime(estimates.estimatedSpeakingTime);
	const readingSeconds = getEstimatedTimeSeconds(
		estimates.estimatedReadingTime
	);
	const speakingSeconds = getEstimatedTimeSeconds(
		estimates.estimatedSpeakingTime
	);
	const maximumSeconds = Math.max(readingSeconds, speakingSeconds);

	card.empty();
	const content = card.createDiv({
		cls: "dynamic-estimated-time",
	});
	const title = content.createDiv({
		cls: "dynamic-estimated-time-title",
	});
	const titleIcon = title.createSpan({
		cls: "dynamic-estimated-time-title-icon",
	});
	setIcon(titleIcon, "clock-3");
	title.createSpan({ text: "Estimated time" });

	const metrics = content.createDiv({
		cls: "dynamic-estimated-time-metrics",
	});
	renderEstimatedTimeMetric(
		metrics,
		"Reading time",
		readingTime,
		"clock-3",
		"book-open",
		"reading",
		maximumSeconds > 0 ? readingSeconds / maximumSeconds : 0
	);
	renderEstimatedTimeMetric(
		metrics,
		"Speaking time",
		speakingTime,
		"mic",
		"audio-lines",
		"speaking",
		maximumSeconds > 0 ? speakingSeconds / maximumSeconds : 0
	);
}

function renderEstimatedTimeMetric(
	parent: HTMLElement,
	label: string,
	value: string,
	valueIconName: string,
	labelIconName: string,
	labelIconModifier: "reading" | "speaking",
	completion: number
): void {
	const metric = parent.createDiv({
		cls: `dynamic-estimated-time-metric dynamic-estimated-time-metric--${labelIconModifier}`,
	});
	const metricLabel = metric.createDiv({
		cls: "dynamic-estimated-time-label",
	});
	const labelIcon = metricLabel.createSpan({
		cls: `dynamic-estimated-time-label-icon dynamic-estimated-time-label-icon--${labelIconModifier}`,
	});
	setIcon(labelIcon, labelIconName);
	metricLabel.createSpan({ text: label });

	const metricValue = metric.createDiv({
		cls: "dynamic-estimated-time-value",
	});
	const valueIcon = metricValue.createSpan({
		cls: "dynamic-estimated-time-value-icon",
	});
	setIcon(valueIcon, valueIconName);
	metricValue.createSpan({
		cls: "dynamic-estimated-time-value-text",
		text: value,
	});
	const hourglassIcon = metricValue.createSpan({
		cls: "dynamic-estimated-time-hourglass-icon",
	});
	setIcon(hourglassIcon, "hourglass");

	const normalizedCompletion = Math.min(1, Math.max(0, completion));
	const activeSegments = normalizedCompletion > 0
		? Math.max(
			1,
			Math.round(normalizedCompletion * ESTIMATED_TIME_PROGRESS_SEGMENTS)
		)
		: 0;
	const progress = metric.createDiv({
		cls: `dynamic-estimated-time-progress dynamic-estimated-time-progress--${labelIconModifier}`,
	});
	progress.setAttribute("role", "progressbar");
	progress.setAttribute("aria-label", `${label} relative completion`);
	progress.setAttribute("aria-valuemin", "0");
	progress.setAttribute("aria-valuemax", "100");
	progress.setAttribute(
		"aria-valuenow",
		String(Math.round(normalizedCompletion * 100))
	);

	for (let index = 0; index < ESTIMATED_TIME_PROGRESS_SEGMENTS; index++) {
		progress.createSpan({
			cls: [
				"dynamic-estimated-time-progress-segment",
				index < activeSegments
					? "dynamic-estimated-time-progress-segment--active"
					: "",
			].filter(Boolean).join(" "),
		});
	}

	metric.setAttribute(
		"aria-label",
		`${label}: ${value}, ${Math.round(normalizedCompletion * 100)}% relative completion`
	);
}
