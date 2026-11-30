import { TimeRange } from "models/value_objects/TimeRange";
import { DailyMapper } from "mappers/DailyMapper";
import { TFile } from "obsidian";
import { StateManager } from "state/StateManager";
import { VaultService } from "services/VaultService";
import { StatsCalculator } from "services/StatsCalculator";
import { Logger } from "utils/Logger";
import { toLocalDateKey } from "utils/DateUtils";

export class StatProcessor {
	private mutationQueue: Promise<void> = Promise.resolve();
	private vaultInitialized = false;

	constructor(private calculator: StatsCalculator,
				private vaultService: VaultService,
				private stateManager: StateManager) {}

	private enqueueMutation<T>(operation: () => Promise<T>): Promise<T> {
		const next = this.mutationQueue.catch(() => undefined).then(operation);
		this.mutationQueue = next.then(() => undefined, () => undefined);
		return next;
	}

	updatePreviewMetrics(path: string, data: string): void {
		
		const currentFilePreview = this.stateManager.getFilePreview(path)
			?? this.stateManager.getFileStatsPerPath(path);

		const previewMetrics = this.vaultService.getContentMetricsFromMemory(data);

		const updatedFilePreview = DailyMapper.mapToFileMetrics({
			...currentFilePreview,
			characters: previewMetrics.characters,
			words: previewMetrics.words,
			sentences: previewMetrics.sentences,
			}
		)

		this.stateManager.setFilePreview(path, updatedFilePreview);
	}

	/** Fill absent recent content totals without replacing tracked daily values. */
	async backfillMissingDailyHistory(days: number): Promise<void> {
		const historicalMetrics = await this.calculator
			.getHistoricalDailyMetrics(days);
		let nonEmptyDays = 0;
		let totalWords = 0;
		for (const date of Object.keys(historicalMetrics)) {
			const metrics = historicalMetrics[date];
			if (metrics === undefined) {
				continue;
			}
			totalWords += metrics.words;
			if (metrics.words > 0) {
				nonEmptyDays++;
			}
		}

		Logger.state("historical daily metrics calculated", {
			days,
			nonEmptyDays,
			totalWords,
		});
		this.stateManager.mergeMissingDailyContentMetrics(historicalMetrics);
	}

	async startDailySession(): Promise<void> {
		
		const today = toLocalDateKey(new Date());
		const dailyMetricsLoad = await this.calculator.getDailyMetrics("today");
		const currentDailyMetrics = this.stateManager.getDailyMetricsByDate(today);

		this.stateManager.emitNewDailyMetrics(today, {
			date: today,
			words: dailyMetricsLoad.words,
			sentences: dailyMetricsLoad.sentences,
			characters: dailyMetricsLoad.characters,
			timeMetrics: {
				activeMinutes: dailyMetricsLoad.timeMetrics.activeMinutes,
				sessions: currentDailyMetrics.timeMetrics.sessions + 1,
			}
		});
	}

	refreshActiveTime(): void {

		const today = toLocalDateKey(new Date());
		
		const currentDailyMetrics = this.stateManager.getDailyMetricsByDate(today);

		this.stateManager.emitNewDailyMetrics(today, {
			timeMetrics: {
				...currentDailyMetrics.timeMetrics,
				activeMinutes: this.calculator.getActiveMinutes(),
			},
		});
	}

	async snapshotLoad(range: TimeRange) {
		const snapshot = await this.calculator.getSnapshot(range);

		this.stateManager.emitNewState({
			volume: {
				...this.stateManager.getVaultMetricsState().volume,
				snapshot: snapshot
			}
		})
	}

	async updateSnapshotLoad(file: TFile): Promise<void> {
		await this.enqueueMutation(() => this.applyMarkdownModification(file));
	}

	private async applyMarkdownModification(file: TFile): Promise<void> {
		if (!this.vaultInitialized) {
			return;
		}

		const previousFileMetrics = this.stateManager.getFileStatsPerPath(file.path);
		const updatedFileMetrics = await this.calculator.getFileMetrics(file);
		this.stateManager.setFileCache(file.path, updatedFileMetrics);

		if (previousFileMetrics === undefined) {
			await this.volumesLoad("all");
			return;
		}

		const currentVolume = this.stateManager.getVaultMetricsState().volume;
		const previousOrphanCount = previousFileMetrics.isOrphanFile ? 1 : 0;
		const updatedOrphanCount = updatedFileMetrics.isOrphanFile ? 1 : 0;

		const totalWords = Math.max(0,
			currentVolume.snapshot.totalWords + updatedFileMetrics.words - previousFileMetrics.words
		);

		this.stateManager.emitNewState({
			volume: {
				...currentVolume,
				snapshot: {
					totalCharacters: Math.max(0, currentVolume.snapshot.totalCharacters
							+ updatedFileMetrics.characters
							- previousFileMetrics.characters),
					totalWords,
					totalSentences: Math.max(0, currentVolume.snapshot.totalSentences
							+ updatedFileMetrics.sentences
							- previousFileMetrics.sentences),
				},

				totalOrphansFiles: Math.max(0, currentVolume.totalOrphansFiles
						+ updatedOrphanCount
						- previousOrphanCount),
				totalVaultSize: Math.max(0, currentVolume.totalVaultSize
						+ updatedFileMetrics.fileSize
						- previousFileMetrics.fileSize),
				averageWordsPerFile: currentVolume.totalMarkdownFiles > 0
						? totalWords / currentVolume.totalMarkdownFiles
						: 0,
			}
		});
	}

	async volumesLoad(range: TimeRange) {
		const volumeMetrics = await this.calculator.getVolumeMetrics(range);

		this.stateManager.emitNewState({
			volume: volumeMetrics
		})
	}

	async estimatesLoad(range: TimeRange): Promise<void> {
		const estimatesMetrics = await this.calculator.getEstimatesMetric(range);

		this.stateManager.emitNewState({
			estimates: estimatesMetrics
		});
	}

	async appearsLoad(range: TimeRange): Promise<void> {
		const appearsMetrics = await this.calculator.getAppearsMetrics(range);

		this.stateManager.emitNewState({
			appears: appearsMetrics
		});
	}

	async streakLoad(range: TimeRange): Promise<void> {
		const streakMetrics = await this.calculator.getStreakMetrics(range);

		this.stateManager.emitNewState({
			streak: streakMetrics
		});
	}

	async storageValuesLoad(range: TimeRange): Promise<void> {
		const storageValuesMetrics = await this.calculator.storageValuesMetrics(range);

		this.stateManager.emitNewState({
			storageValues: storageValuesMetrics
		});
	}

	async processNewMarkdownFile(file: TFile): Promise<void> {
		await this.enqueueMutation(async () => {
			if (!this.vaultInitialized) {
				return;
			}

			if (this.stateManager.getFileStatsPerPath(file.path) !== undefined) {
				await this.applyMarkdownModification(file);
				return;
			}

			const currentVolume = this.stateManager.getVaultMetricsState().volume;
			const fileMetrics = await this.calculator.getFileMetrics(file);
			this.stateManager.setFileCache(file.path, fileMetrics);

			const totalWords = currentVolume.snapshot.totalWords + fileMetrics.words;
			const totalMarkdownFiles = currentVolume.totalMarkdownFiles + 1;

			this.stateManager.emitNewState({
				volume: {
					...currentVolume,
					snapshot: {
						totalCharacters: currentVolume.snapshot.totalCharacters + fileMetrics.characters,
						totalWords,
						totalSentences: currentVolume.snapshot.totalSentences + fileMetrics.sentences
					},

					totalMarkdownFiles,
					totalFiles: currentVolume.totalFiles + 1,
					totalOrphansFiles: currentVolume.totalOrphansFiles + (fileMetrics.isOrphanFile ? 1 : 0),
					totalVaultSize: currentVolume.totalVaultSize + fileMetrics.fileSize,
					averageWordsPerFile: totalWords / totalMarkdownFiles,
				}
			});
		});
	}

	async processDeletedMarkdownFile(file: TFile): Promise<void> {
		await this.enqueueMutation(async () => {
			if (!this.vaultInitialized) {
				return;
			}

			const cachedFileMetrics = this.stateManager.getFileStatsPerPath(file.path);
			this.stateManager.removeFileCache(file.path);

			if (cachedFileMetrics === undefined) {
				await this.volumesLoad("all");
				return;
			}

			const currentVolume = this.stateManager.getVaultMetricsState().volume;
			const totalWords = Math.max(0, currentVolume.snapshot.totalWords - cachedFileMetrics.words);
			const totalMarkdownFiles = Math.max(0, currentVolume.totalMarkdownFiles - 1);

			this.stateManager.emitNewState({
				volume: {
					...currentVolume,
					snapshot: {
						totalWords,
						totalCharacters: Math.max(0, currentVolume.snapshot.totalCharacters - cachedFileMetrics.characters),
						totalSentences: Math.max(0, currentVolume.snapshot.totalSentences - cachedFileMetrics.sentences)
					},

					totalMarkdownFiles,
					totalFiles: Math.max(0, currentVolume.totalFiles - 1),
					totalOrphansFiles: Math.max(0, currentVolume.totalOrphansFiles - (cachedFileMetrics.isOrphanFile ? 1 : 0)),
					totalVaultSize: Math.max(0, currentVolume.totalVaultSize - cachedFileMetrics.fileSize),
					averageWordsPerFile: totalMarkdownFiles > 0 ? totalWords / totalMarkdownFiles : 0,
				}
			});
		});
	}

	processFolders(): void {
		const currentVolume = this.stateManager.getVaultMetricsState().volume;

		this.stateManager.emitNewState({
			volume: {
				...currentVolume,
				totalFolders: this.vaultService.getTotalFolders(),
			}
		});
	}

	processNewAttachment(file: TFile): void {
		const currentVolume = this.stateManager.getVaultMetricsState().volume;

		this.stateManager.emitNewState({
			volume: {
				...currentVolume,
				totalFiles: currentVolume.totalFiles + 1,
				totalAttachments: currentVolume.totalAttachments + 1,
				totalVaultSize: currentVolume.totalVaultSize + file.stat.size,
			}
		});
	}

	processDeletedAttachment(file: TFile): void {
		const currentVolume = this.stateManager.getVaultMetricsState().volume;

		this.stateManager.emitNewState({
			volume: {
				...currentVolume,
				totalFiles: Math.max(0, currentVolume.totalFiles - 1),
				totalAttachments: Math.max(0, currentVolume.totalAttachments - 1),
				totalVaultSize: Math.max(0, currentVolume.totalVaultSize - file.stat.size),
			}
		});
	}

	processModifiedAttachment(): void {
		const currentVolume = this.stateManager.getVaultMetricsState().volume;

		this.stateManager.emitNewState({
			volume: {
				...currentVolume,
				totalVaultSize: this.vaultService.getTotalVaultSize(),
			}
		});
	}

	async processRenamedFile(file: TFile, oldPath: string): Promise<void> {
		if (file.extension !== "md") {
			return;
		}

		await this.enqueueMutation(async () => {
			if (!this.vaultInitialized) {
				return;
			}

			const cachedMetrics = this.stateManager.getFileStatsPerPath(oldPath);
			this.stateManager.removeFileCache(oldPath);

			if (cachedMetrics) {
				this.stateManager.setFileCache(file.path, {
					...cachedMetrics,
					name: file.name,
					path: file.path,
				});
			} else {
				this.stateManager.setFileCache(
					file.path,
					await this.calculator.getFileMetrics(file)
				);
			}

			this.stateManager.notifyFileCacheChanged();
		});
	}

	/**
	 * Recalculate and emit metrics derived from the current metadata cache
	 * for Markdown files inside the selected range.
	 */
	async refreshMetadataMetrics(range: TimeRange) {
		await this.appearsLoad(range);
	}

	async vaultLoad(range: TimeRange) {
		await this.enqueueMutation(async () => {
			const files = this.vaultService.getFilesByRange(range);

			if (range === "all") {
				this.stateManager.clearFileCache();
			}

			await Promise.all(files.map(async (file) => {
				const stats = await this.calculator.getFileMetrics(file);
				this.stateManager.setFileCache(file.path, stats);
			}));

			if (range === "all") {
				this.vaultInitialized = true;
			}

			const metricLoads = [
				["volume", this.volumesLoad(range)],
				["estimates", this.estimatesLoad(range)],
				["appears", this.appearsLoad(range)],
				["streak", this.streakLoad(range)],
				["storageValues", this.storageValuesLoad(range)],
			] as const;

			await Promise.all(metricLoads.map(async ([group, load]) => {
				try {
					await load;
				} catch (error) {
					Logger.state("vault metric load failed", {
						group,
						error: error instanceof Error ? error.message : String(error),
					});
				}
			}));
		});
	}
}
