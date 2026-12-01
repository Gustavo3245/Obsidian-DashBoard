import { VaultMetrics } from "models/VaultMetrics";
import { FileMetrics } from "models/FileMetrics";
import { DailyMetrics } from "models/DailyMetrics";
import { TimeRange } from "models/value_objects/TimeRange";
import { TFile} from "obsidian";
import { SessionService } from "./SessionService";
import { VaultService } from "./VaultService";
import { MetadataAnalyzer } from "analyzer/MetadataAnalyzer";
import { StateManager } from "state/StateManager";
import { ContentMetrics } from "analyzer/ContentAnalyzer";
import { toLocalDateKey } from "utils/DateUtils";

export class StatsCalculator {
	constructor(private vaultService: VaultService,
				private metadataAnalyzer: MetadataAnalyzer,
				private sessionService: SessionService,
				private stateManager: StateManager){}

	getActiveMinutes(): number {
		return this.sessionService.getActiveMinutes();
	}

	resetSessionActiveTime(): void {
		this.sessionService.resetActiveTime();
	}
	 
	async getFileMetrics(file: TFile): Promise<FileMetrics> {
		const contentMetrics = await this.vaultService.getFileContentMetrics(file);

		return {
			name: file.name,
			path: file.path,
			fileSize: file.stat.size,
			characters: contentMetrics.characters,
			words: contentMetrics.words,
			sentences: contentMetrics.sentences,
			readingTime: this.vaultService.getEstimatedReadingTime(contentMetrics.words),
			isOrphanFile: this.vaultService.isOrphanFile(file)
		}
	}

	async getDailyMetrics(range: TimeRange): Promise<DailyMetrics> {
		const snapshotValues = await this.getSnapshot(range);

		return {
			date: toLocalDateKey(new Date()),
			words: snapshotValues.totalWords,
			characters: snapshotValues.totalCharacters,
			sentences: snapshotValues.totalSentences,
			timeMetrics: {
				activeMinutes: this.sessionService.getActiveMinutes(),
				sessions: 1
			}
		}
	}

	/**
	 * Seed today's initial content totals only from Markdown files created today,
	 * avoiding duplicating archival notes that were modified before plugin startup.
	 */
	async getInitialTodayMetrics(): Promise<DailyMetrics> {
		const createdToday = this.vaultService.getFilesCreatedToday();
		const filesMetrics = await Promise.all(
			createdToday.map((file) => this.vaultService.getFileContentMetrics(file))
		);

		return {
			date: toLocalDateKey(new Date()),
			words: filesMetrics.reduce((total, file) => total + file.words, 0),
			characters: filesMetrics.reduce((total, file) => total + file.characters, 0),
			sentences: filesMetrics.reduce((total, file) => total + file.sentences, 0),
			timeMetrics: {
				activeMinutes: this.sessionService.getActiveMinutes(),
				sessions: 1,
			},
		};
	}

	/**
	 * Estimate daily content totals for the days before the current local day.
	 * Each Markdown file contributes its current content metrics to the local day
	 * represented by its last modification timestamp. When that timestamp is not
	 * inside the historical window, a creation timestamp inside the window is used
	 * as a conservative fallback.
	 */
	async getHistoricalDailyMetrics(
		days: number,
		today = new Date()
	): Promise<Record<string, DailyMetrics>> {
		const normalizedDays = Number.isFinite(days)
			? Math.max(0, Math.floor(days))
			: 0;
		const startOfToday = new Date(
			today.getFullYear(),
			today.getMonth(),
			today.getDate()
		);
		const firstDay = new Date(startOfToday);
		firstDay.setDate(startOfToday.getDate() - normalizedDays);
		const endOfPreviousDay = new Date(startOfToday.getTime() - 1);
		const history: Record<string, DailyMetrics> = {};

		for (let offset = normalizedDays; offset >= 1; offset--) {
			const date = new Date(startOfToday);
			date.setDate(startOfToday.getDate() - offset);
			const dateKey = toLocalDateKey(date);
			history[dateKey] = {
				date: dateKey,
				words: 0,
				characters: 0,
				sentences: 0,
				timeMetrics: {
					activeMinutes: 0,
					sessions: 0,
				},
			};
		}

		if (normalizedDays === 0) {
			return history;
		}

		const startTimestamp = firstDay.getTime();
		const endTimestamp = endOfPreviousDay.getTime();
		const files = this.vaultService.getFilesByRange("all");
		const historicalFiles: Array<{ file: TFile; timestamp: number }> = [];
		for (const file of files) {
			const timestamp = this.getHistoricalFileTimestamp(
				file,
				startTimestamp,
				endTimestamp
			);
			if (timestamp !== null) {
				historicalFiles.push({ file, timestamp });
			}
		}
		const filesMetrics: Array<{ dateKey: string; metrics: ContentMetrics }> = await Promise.all(historicalFiles.map(
			async ({ file, timestamp }) => ({
				dateKey: toLocalDateKey(new Date(timestamp)),
				metrics: await this.vaultService.getFileContentMetrics(file),
			})
		));

		for (const { dateKey, metrics } of filesMetrics) {
			const dailyMetrics = history[dateKey];
			if (!dailyMetrics) {
				continue;
			}

			dailyMetrics.words += metrics.words;
			dailyMetrics.characters += metrics.characters;
			dailyMetrics.sentences += metrics.sentences;
		}

		return history;
	}

	private getHistoricalFileTimestamp(
		file: TFile,
		startTimestamp: number,
		endTimestamp: number
	): number | null {
		if (file.stat.mtime >= startTimestamp && file.stat.mtime <= endTimestamp) {
			return file.stat.mtime;
		}

		if (file.stat.ctime >= startTimestamp && file.stat.ctime <= endTimestamp) {
			return file.stat.ctime;
		}

		return null;
	}

	async getSnapshot(range: TimeRange): Promise<VaultMetrics['volume']['snapshot']> {
		const relevantFiles = this.vaultService.getFilesByRange(range);
		
		const filesMetrics = await Promise.all(
			relevantFiles.map((file) => this.getFileMetrics(file))
		);

		return {
			totalCharacters: filesMetrics.reduce((total, file) => total + file.characters, 0),
			totalWords: filesMetrics.reduce((total, file) => total + file.words, 0),
			totalSentences: filesMetrics.reduce((total, file) => total + file.sentences, 0)
		};
	}

	buildVolumeMetricsFromFiles(
		filesMetrics: readonly FileMetrics[]
	): VaultMetrics["volume"] {
		const chars = filesMetrics.reduce((total, file) => total + file.characters, 0);
		const words = filesMetrics.reduce((total, file) => total + file.words, 0);
		const sentences = filesMetrics.reduce((total, file) => total + file.sentences, 0);
		const orphans = filesMetrics.reduce(
			(total, file) => total + (file.isOrphanFile ? 1 : 0),
			0
		);

		return {
			snapshot: {
				totalCharacters: chars,
				totalWords: words,
				totalSentences: sentences
			},
			totalMarkdownFiles: this.vaultService.getTotalMarkdownFiles(),
			totalFiles: this.vaultService.getTotalFiles(),
			totalFolders: this.vaultService.getTotalFolders(),
			totalAttachments: this.vaultService.getTotalAttachments(),
			totalOrphansFiles: orphans,
			totalVaultSize: this.vaultService.getTotalVaultSize(),
			averageWordsPerFile: filesMetrics.length > 0 ? words / filesMetrics.length : 0
		};
	}

	async getVolumeMetrics(range: TimeRange): Promise<VaultMetrics['volume']> {
		const relevantFiles = this.vaultService.getFilesByRange(range);

		const filesMetrics = await Promise.all(
			relevantFiles.map((file) => this.getFileMetrics(file))
		);

		return this.buildVolumeMetricsFromFiles(filesMetrics);
	}

	getDerivedEstimatesFromTotalWords(
		totalWords: number,
		range: TimeRange = "all"
	): VaultMetrics["estimates"] {
		return {
			estimatedReadingTime: this.vaultService.getEstimatedReadingTime(totalWords),
			estimatedSpeakingTime: this.vaultService.getEstimatedSpeakingTime(totalWords),
			dailyAverageWords: this.vaultService.calculateRollingDailyAverageWords(
				range,
				this.stateManager.getDailyMetricsState()
			),
		};
	}

	async getEstimatesMetric(range: TimeRange): Promise<VaultMetrics['estimates']> {
		const relevantFiles = this.vaultService.getFilesByRange(range);
		const totalWords = await this.vaultService.getTotalWords(relevantFiles);
		return this.getDerivedEstimatesFromTotalWords(totalWords, range);
	}

	async getAppearsMetrics(range: TimeRange): Promise<VaultMetrics['appears']> {
		const relevantFiles = this.vaultService.getFilesByRange(range);

		return {
			mostAppearsTag: this.vaultService.getMostAppearsTagInAllContent(relevantFiles),
			mostAppearsTagInFrontMatter: this.metadataAnalyzer.getMostAppearsTagInFrontMatter(relevantFiles),
			minorAppearsTag: this.metadataAnalyzer.getMinorAppearsTagInAllContent(relevantFiles),
			totalUniqueTags: this.metadataAnalyzer.getTotalUniqueTags(relevantFiles),
			mostActiveFolder: this.vaultService.mostActiveFolder(relevantFiles),
			lastModifiedFile: this.vaultService.getLastModifiedMarkDownFile(relevantFiles),
			lastModifiedFiles: this.vaultService.getActiveMarkDownFiles(relevantFiles),
		}
	}

	getStreakMetricsSync(range: TimeRange = "all"): VaultMetrics["streak"] {
		const activeDates = this.vaultService.getActiveDates(
			range,
			this.stateManager.getDailyMetricsState()
		);

		return {
			streakCount: this.vaultService.calculateStreakCount(activeDates),
			longestStreak: this.vaultService.calculateLongestStreak(activeDates)
		};
	}

	async getStreakMetrics(range: TimeRange): Promise<VaultMetrics['streak']> {
		return this.getStreakMetricsSync(range);
	}

	getStorageValuesMetricsSync(range: TimeRange = "all"): VaultMetrics["storageValues"] {
		const dailyMetrics = this.vaultService.getDailyMetricsByRange(
			range,
			this.stateManager.getDailyMetricsState()
		);

		return {
			mostActiveDay: this.vaultService.calculateMostActiveDay(dailyMetrics),
			mostActiveWeek: this.vaultService.calculateMostActiveWeek(dailyMetrics),
			mostActiveMonth: this.vaultService.calculateMostActiveMonth(dailyMetrics)
		};
	}

	async storageValuesMetrics(range: TimeRange): Promise<VaultMetrics['storageValues']> {
		return this.getStorageValuesMetricsSync(range);
	}

}
