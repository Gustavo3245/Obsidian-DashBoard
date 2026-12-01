import { DailyMetrics } from "models/DailyMetrics";
import { toLocalDateKey } from "utils/DateUtils";

export function renderWritingStreakCard(
	card: HTMLElement,
	streakCount: number,
	dailyHistory: Record<string, DailyMetrics>,
	isWorkspace: boolean
): void {
	const cellGap = 2;
	const baseCellSize = isWorkspace ? 8 : 9;
	const horizontalCellSize = Math.floor(
		(card.clientWidth - 48 - (52 * cellGap)) / 53
	);
	const verticalCellSize = Math.floor(
		(card.clientHeight - 54 - (6 * cellGap)) / 7
	);
	const cellSize = isWorkspace
		? Math.max(
			baseCellSize,
			Math.min(20, horizontalCellSize, verticalCellSize)
		)
		: baseCellSize;
	const availableWidth = Math.max(0, card.clientWidth - 38);

	card.style.setProperty(
		"--dynamic-streak-cell-size",
		`${cellSize}px`
	);
	card.style.setProperty(
		"--dynamic-streak-cell-gap",
		`${cellGap}px`
	);
	const visibleWeeks = Math.max(
		4,
		Math.min(53, Math.floor((availableWidth + cellGap) / (cellSize + cellGap)))
	);

	card.empty();

	const header = card.createDiv({
		cls: "dynamic-writing-streak-header",
	});
	header.createSpan({
		cls: "dynamic-writing-streak-title",
		text: "Writing streak",
	});
	const currentStreak = header.createSpan({
		cls: "dynamic-writing-streak-current",
	});
	currentStreak.appendText("Current streak: ");
	currentStreak.createSpan({
		cls: "dynamic-writing-streak-current-value",
		text: `${streakCount} ${streakCount === 1 ? "day" : "days"}`,
	});

	const body = card.createDiv({
		cls: "dynamic-writing-streak-body",
	});
	const weekdayLabels = body.createDiv({
		cls: "dynamic-writing-streak-weekdays",
	});
	for (const label of ["S", "M", "T", "W", "T", "F", "S"]) {
		weekdayLabels.createSpan({ text: label });
	}

	const chart = body.createDiv({
		cls: "dynamic-writing-streak-chart",
	});
	const calendar = chart.createDiv({
		cls: "dynamic-writing-streak-calendar",
	});
	const dates = getStreakDates(visibleWeeks);
	const today = getStartOfLocalDay(new Date()).getTime();
	const oldestVisibleDate = new Date(today);
	oldestVisibleDate.setDate(oldestVisibleDate.getDate() - 364);
	const oldestVisibleTime = oldestVisibleDate.getTime();
	const maximumWords = Math.max(
		0,
		...dates
			.filter((date) => date.getTime() >= oldestVisibleTime && date.getTime() <= today)
			.map((date) => dailyHistory[toLocalDateKey(date)]?.words ?? 0)
	);

	for (let weekIndex = 0; weekIndex < visibleWeeks; weekIndex++) {
		const week = calendar.createDiv({
			cls: "dynamic-writing-streak-week",
		});

		for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
			const date = dates[(weekIndex * 7) + dayIndex];
			if (!date) {
				continue;
			}
			const dateKey = toLocalDateKey(date);
			const words = dailyHistory[dateKey]?.words ?? 0;
			const isOutsideYear = date.getTime() < oldestVisibleTime || date.getTime() > today;
			const level = isOutsideYear ? 0 : getStreakLevel(words, maximumWords);
			const cell = week.createDiv({
				cls: `dynamic-writing-streak-cell dynamic-writing-streak-cell--level-${level}`,
			});

			if (isOutsideYear) {
				cell.addClass("dynamic-writing-streak-cell--future");
			}

			cell.setAttribute("title", `${dateKey}: ${words} words`);
			cell.setAttribute("aria-label", `${dateKey}: ${words} words`);
		}
	}

	const months = chart.createDiv({
		cls: "dynamic-writing-streak-months",
	});
	const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "short" });

	for (let weekIndex = 0; weekIndex < visibleWeeks; weekIndex++) {
		const weekDates = dates.slice(weekIndex * 7, (weekIndex + 1) * 7);
		const monthStart = weekDates.find(
			(date) => date.getDate() === 1 && date.getTime() <= today
		);
		const monthLabelDate = monthStart ?? (weekIndex === 0 ? weekDates[0] : undefined);
		const slot = months.createSpan({
			cls: "dynamic-writing-streak-month-slot",
		});

		if (monthLabelDate) {
			slot.createSpan({
				cls: "dynamic-writing-streak-month-label",
				text: monthFormatter.format(monthLabelDate),
			});
		}
	}
}

function getStreakDates(visibleWeeks: number): Date[] {
	const today = getStartOfLocalDay(new Date());
	const firstSunday = new Date(today);
	firstSunday.setDate(today.getDate() - today.getDay() - ((visibleWeeks - 1) * 7));
	const dates: Date[] = [];

	for (let offset = 0; offset < visibleWeeks * 7; offset++) {
		const date = new Date(firstSunday);
		date.setDate(firstSunday.getDate() + offset);
		dates.push(date);
	}

	return dates;
}

function getStreakLevel(words: number, maximumWords: number): number {
	if (words <= 0 || maximumWords <= 0) {
		return 0;
	}

	return Math.min(4, Math.max(1, Math.ceil((words / maximumWords) * 4)));
}

function getStartOfLocalDay(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
