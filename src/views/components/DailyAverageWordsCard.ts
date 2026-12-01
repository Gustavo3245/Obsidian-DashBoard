import { DailyMetrics } from "models/DailyMetrics";
import { getDashboardDailyAverageWords } from "views/data/DashboardActivityData";
import {
	formatDailyWordsAxisValue,
	formatTrendPercentage,
	getDailyWordsAxisMaximum,
	parseDailyWordsDate,
} from "views/formatters/DashboardFormatters";

export function renderDailyAverageWordsCard(
	card: HTMLElement,
	dailyHistory: Record<string, DailyMetrics>
): void {
	const metric = getDashboardDailyAverageWords(dailyHistory);
	const availablePlotWidth = Math.max(0, card.clientWidth - 64);
	const visibleDays = Math.max(
		7,
		Math.min(30, Math.floor((availablePlotWidth + 2) / 8))
	);
	const points = metric.points.slice(-visibleDays);
	const axisMaximum = getDailyWordsAxisMaximum(
		points.map((point) => point.words),
		metric.currentAverage
	);
	const changeDirection = metric.changePercentage > 0
		? "positive"
		: metric.changePercentage < 0 ? "negative" : "neutral";
	const formattedChangePercentage = formatTrendPercentage(
		metric.changePercentage
	);

	card.empty();
	const content = card.createDiv({
		cls: "dynamic-daily-average",
	});
	content.setAttribute(
		"aria-label",
		`Daily average words: ${metric.currentAverage.toFixed(1)}, ${formattedChangePercentage} versus the previous 30 days`
	);
	const header = content.createDiv({
		cls: "dynamic-daily-average-header",
	});
	const heading = header.createDiv({
		cls: "dynamic-daily-average-heading",
	});
	const title = heading.createDiv({
		cls: "dynamic-daily-average-title",
	});
	title.createSpan({ text: "Daily average words" });
	heading.createDiv({
		cls: "dynamic-daily-average-subtitle",
		text: "Based on the last 30 days",
	});
	const trend = header.createDiv({
		cls: `dynamic-daily-average-trend dynamic-daily-average-trend--${changeDirection}`,
	});
	trend.createDiv({
		cls: "dynamic-daily-average-change",
		text: formattedChangePercentage,
	});
	trend.createDiv({
		cls: "dynamic-daily-average-comparison",
		text: "vs previous 30 days",
	});

	const body = content.createDiv({
		cls: "dynamic-daily-average-body",
	});
	body.createDiv({
		cls: "dynamic-daily-average-value",
		text: metric.currentAverage.toFixed(1),
	});
	const graph = body.createDiv({
		cls: "dynamic-daily-average-graph",
	});
	const yAxis = graph.createDiv({
		cls: "dynamic-daily-average-y-axis",
	});
	for (const value of [axisMaximum, axisMaximum / 2, 0]) {
		yAxis.createSpan({ text: formatDailyWordsAxisValue(value) });
	}

	const plot = graph.createDiv({
		cls: "dynamic-daily-average-plot",
	});
	plot.style.gridTemplateColumns = `repeat(${points.length}, minmax(0, 1fr))`;
	const averageLine = plot.createDiv({
		cls: "dynamic-daily-average-line",
	});
	averageLine.style.bottom = axisMaximum > 0
		? `${Math.min(100, (metric.currentAverage / axisMaximum) * 100)}%`
		: "0";

	for (const [index, point] of points.entries()) {
		const pointIndex = metric.points.length - points.length + index;
		const previousWords = pointIndex > 0
			? metric.points[pointIndex - 1]?.words ?? 0
			: metric.previousPeriodLastDayWords;
		const dailyChangePercentage = previousWords > 0
			? ((point.words - previousWords) / previousWords) * 100
			: point.words > 0 ? 100 : 0;
		const dailyDescription = `${point.dateKey}: ${point.words} words, ${formatTrendPercentage(dailyChangePercentage)} vs previous day`;
		const bar = plot.createDiv({
			cls: [
				"dynamic-daily-average-bar",
				point.words === 0 ? "dynamic-daily-average-bar--empty" : "",
			].filter(Boolean).join(" "),
		});
		bar.style.height = axisMaximum > 0
			? `${Math.min(100, (point.words / axisMaximum) * 100)}%`
			: "0";
		bar.setAttribute("title", dailyDescription);
		bar.setAttribute("aria-label", dailyDescription);
	}

	const xAxis = graph.createDiv({
		cls: "dynamic-daily-average-x-axis",
	});
	xAxis.style.gridTemplateColumns = `repeat(${points.length}, minmax(0, 1fr))`;
	const labelIndexes = new Set(
		[0, 0.25, 0.5, 0.75, 1].map((ratio) =>
			Math.round((points.length - 1) * ratio)
		)
	);
	const dateFormatter = new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
	});

	for (const [index, point] of points.entries()) {
		const slot = xAxis.createSpan({
			cls: "dynamic-daily-average-date-slot",
		});
		if (labelIndexes.has(index)) {
			slot.createSpan({
				cls: "dynamic-daily-average-date-label",
				text: dateFormatter.format(parseDailyWordsDate(point.dateKey)),
			});
		}
	}
}
