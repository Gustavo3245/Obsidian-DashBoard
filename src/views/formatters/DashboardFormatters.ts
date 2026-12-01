export type EstimatedTimeInput =
	| {
		hours: number;
		minutes: number;
		seconds: number;
		totalSeconds?: number;
	}
	| string;

export function getPaletteColor(colors: readonly string[], index: number): string {
	return colors[index] ?? colors[colors.length - 1] ?? "var(--color-purple)";
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
	const elapsedMinutes = Math.max(0, Math.floor((now - timestamp) / 60_000));

	if (elapsedMinutes < 1) {
		return "just now";
	}

	if (elapsedMinutes < 60) {
		return `${elapsedMinutes}m ago`;
	}

	const elapsedHours = Math.floor(elapsedMinutes / 60);
	if (elapsedHours < 24) {
		return `${elapsedHours}h ago`;
	}

	const elapsedDays = Math.floor(elapsedHours / 24);
	return `${elapsedDays}d ago`;
}

export function formatSummaryRatio(value: number): string {
	return value.toFixed(1).replace(/\.0$/, "");
}

export function formatTrendPercentage(value: number): string {
	if (!Number.isFinite(value)) {
		return "→ 0.0%";
	}

	if (value > 999) {
		return "↑ 999%+";
	}

	const direction = value > 0 ? "↑" : value < 0 ? "↓" : "→";
	return `${direction} ${Math.abs(value).toFixed(1)}%`;
}

export function formatStorageSize(
	bytes: number,
	maximumFractionDigits = 2
): string {
	const normalizedBytes = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
	const units = ["B", "KB", "MB", "GB", "TB"] as const;
	const unitIndex = normalizedBytes > 0
		? Math.min(Math.floor(Math.log(normalizedBytes) / Math.log(1024)), units.length - 1)
		: 0;
	const value = normalizedBytes / 1024 ** unitIndex;

	return `${value.toLocaleString("en-US", { maximumFractionDigits })} ${units[unitIndex]}`;
}

export function getEstimatedTimeSeconds(value: EstimatedTimeInput): number {
	if (typeof value === "string") {
		return 0;
	}

	const calculatedSeconds = value.totalSeconds
		?? (value.hours * 3600) + (value.minutes * 60) + value.seconds;

	return Number.isFinite(calculatedSeconds)
		? Math.max(0, calculatedSeconds)
		: 0;
}

export function formatEstimatedTime(value: EstimatedTimeInput): string {
	if (typeof value === "string") {
		return "00h 00m 00s";
	}

	const formatUnit = (unit: number): string => {
		const normalizedUnit = Math.max(0, Math.floor(unit));
		return `${normalizedUnit < 10 ? "0" : ""}${normalizedUnit}`;
	};
	return `${formatUnit(value.hours)}h ${formatUnit(value.minutes)}m ${formatUnit(value.seconds)}s`;
}

export function getDailyWordsAxisMaximum(
	values: number[],
	average: number
): number {
	const maximum = Math.max(0, average, ...values);
	if (maximum === 0) {
		return 0;
	}

	const magnitude = 10 ** Math.floor(Math.log10(maximum));
	const normalized = maximum / magnitude;
	const multiplier = normalized <= 1
		? 1
		: normalized <= 2 ? 2 : normalized <= 4 ? 4 : normalized <= 8 ? 8 : 10;
	return multiplier * magnitude;
}

export function formatDailyWordsAxisValue(value: number): string {
	return value.toLocaleString("en-US", {
		notation: "compact",
		maximumFractionDigits: 1,
	});
}

export function parseDailyWordsDate(dateKey: string): Date {
	const [year, month, day] = dateKey.split("-").map(Number);
	return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}
