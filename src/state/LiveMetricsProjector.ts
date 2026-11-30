import { DailyMapper } from "mappers/DailyMapper";
import { DailyMetrics } from "models/DailyMetrics";
import { FileMetrics } from "models/FileMetrics";
import { VaultMetrics } from "models/VaultMetrics";
import { VaultService } from "services/VaultService";
import { toLocalDateKey } from "utils/DateUtils";

export interface PreviewContentDelta {
	words: number;
	characters: number;
	sentences: number;
	hasChanges: boolean;
}

/**
 * Compute aggregate unsaved content deltas by comparing preview metrics
 * against confirmed per-file base metrics.
 */
export function computePreviewDelta(
	baseCache: ReadonlyMap<string, FileMetrics>,
	previewCache: ReadonlyMap<string, FileMetrics>
): PreviewContentDelta {
	let words = 0;
	let characters = 0;
	let sentences = 0;
	let hasChanges = false;

	for (const [path, preview] of previewCache.entries()) {
		const base = baseCache.get(path);
		if (base === undefined) {
			continue;
		}

		const deltaWords = preview.words - base.words;
		const deltaCharacters = preview.characters - base.characters;
		const deltaSentences = preview.sentences - base.sentences;

		if (deltaWords !== 0 || deltaCharacters !== 0 || deltaSentences !== 0) {
			words += deltaWords;
			characters += deltaCharacters;
			sentences += deltaSentences;
			hasChanges = true;
		}
	}

	return { words, characters, sentences, hasChanges };
}

/**
 * Project unsaved preview deltas onto confirmed VaultMetrics without mutating
 * or persisting the confirmed snapshot.
 */
export function projectLiveVaultMetrics(
	confirmed: VaultMetrics,
	baseCache: ReadonlyMap<string, FileMetrics>,
	previewCache: ReadonlyMap<string, FileMetrics>
): VaultMetrics {
	if (previewCache.size === 0) {
		return confirmed;
	}

	const delta = computePreviewDelta(baseCache, previewCache);
	if (!delta.hasChanges) {
		return confirmed;
	}

	const totalWords = Math.max(0, confirmed.volume.snapshot.totalWords + delta.words);
	const totalCharacters = Math.max(
		0,
		confirmed.volume.snapshot.totalCharacters + delta.characters
	);
	const totalSentences = Math.max(
		0,
		confirmed.volume.snapshot.totalSentences + delta.sentences
	);

	return {
		...confirmed,
		volume: {
			...confirmed.volume,
			snapshot: {
				totalWords,
				totalCharacters,
				totalSentences,
			},
			averageWordsPerFile: confirmed.volume.totalMarkdownFiles > 0
				? totalWords / confirmed.volume.totalMarkdownFiles
				: 0,
		},
		estimates: {
			...confirmed.estimates,
			estimatedReadingTime: VaultService.estimateReadingTime(totalWords),
			estimatedSpeakingTime: VaultService.estimateSpeakingTime(totalWords),
		},
	};
}

/**
 * Project unsaved preview deltas onto today's entry in dailyHistory without
 * mutating the persisted history.
 */
export function projectLiveDailyMetrics(
	confirmedHistory: Record<string, DailyMetrics>,
	baseCache: ReadonlyMap<string, FileMetrics>,
	previewCache: ReadonlyMap<string, FileMetrics>,
	todayKey = toLocalDateKey(new Date())
): Record<string, DailyMetrics> {
	if (previewCache.size === 0) {
		return confirmedHistory;
	}

	const delta = computePreviewDelta(baseCache, previewCache);
	if (!delta.hasChanges) {
		return confirmedHistory;
	}

	const baseToday = confirmedHistory[todayKey] ?? DailyMapper.getEmptyDailyMetrics();

	return {
		...confirmedHistory,
		[todayKey]: DailyMapper.mapToDailyMetrics({
			...baseToday,
			date: todayKey,
			words: Math.max(0, baseToday.words + delta.words),
			characters: Math.max(0, baseToday.characters + delta.characters),
			sentences: Math.max(0, baseToday.sentences + delta.sentences),
		}),
	};
}

/**
 * Return cached per-file metrics with unsaved previews overlaid where available.
 */
export function projectLiveFilesStats(
	baseCache: ReadonlyMap<string, FileMetrics>,
	previewCache: ReadonlyMap<string, FileMetrics>
): FileMetrics[] {
	if (previewCache.size === 0) {
		return [...baseCache.values()];
	}

	const files: FileMetrics[] = [];
	for (const [path, base] of baseCache.entries()) {
		files.push(previewCache.get(path) ?? base);
	}
	return files;
}
