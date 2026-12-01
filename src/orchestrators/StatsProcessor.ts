import { VaultMetrics } from "models/VaultMetrics";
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
	private activeSessionDate: string | null = null;
	private sessionBaseActiveMinutes = 0;

	constructor(private calculator: StatsCalculator,
				private vaultService: VaultService,
				private stateManager: StateManager) {}

	private enqueueMutation<T>(operation: () => Promise<T>): Promise<T> {
		const next = this.mutationQueue.catch(() => undefined).then(operation);
		this.mutationQueue = next.then(() => undefined, () => undefined);
		return next;
	}

	updatePreviewMetrics(path: string, data: string): void {
		if (!this.vaultInitialized) {
			return;
		}

		const baseFileMetrics = this.stateManager.getFileStatsPerPath(path);
		if (baseFileMetrics === undefined) {
			return;
		}

		const previewMetrics = this.vaultService.getContentMetricsFromMemory(data);
		if (previewMetrics.words === baseFileMetrics.words
			&& previewMetrics.characters === baseFileMetrics.characters
			&& previewMetrics.sentences === baseFileMetrics.sentences) {
			this.stateManager.clearFilePreview(path);
			return;
		}

		const currentPreview = this.stateManager.getFilePreview(path);
		if (currentPreview !== undefined
			&& currentPreview.words === previewMetrics.words
			&& currentPreview.characters === previewMetrics.characters
			&& currentPreview.sentences === previewMetrics.sentences) {
			return;
		}

		const updatedFilePreview = DailyMapper.mapToFileMetrics({
			...baseFileMetrics,
			characters: previewMetrics.characters,
			words: previewMetrics.words,
			sentences: previewMetrics.sentences,
		});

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
		const hasTrackedToday = this.stateManager.hasDailyMetricsForDate(today);
		const currentDailyMetrics = this.stateManager.getDailyMetricsByDate(today);
		this.activeSessionDate = today;
		this.sessionBaseActiveMinutes = currentDailyMetrics.timeMetrics.activeMinutes;

		if (hasTrackedToday) {
			this.stateManager.emitNewDailyMetrics(today, {
				date: today,
				words: currentDailyMetrics.words,
				sentences: currentDailyMetrics.sentences,
				characters: currentDailyMetrics.characters,
				timeMetrics: {
					activeMinutes:
						this.sessionBaseActiveMinutes + this.calculator.getActiveMinutes(),
					sessions: currentDailyMetrics.timeMetrics.sessions + 1,
				},
			});
			return;
		}

		const initialTodayMetrics = await this.calculator.getInitialTodayMetrics();
		this.stateManager.emitNewDailyMetrics(today, {
			date: today,
			words: initialTodayMetrics.words,
			sentences: initialTodayMetrics.sentences,
			characters: initialTodayMetrics.characters,
			timeMetrics: {
				activeMinutes: this.calculator.getActiveMinutes(),
				sessions: 1,
			},
		});
	}

	refreshActiveTime(): void {
		const today = toLocalDateKey(new Date());
		const rolledOver = this.ensureActiveSessionDate(today);
		const currentDailyMetrics = this.stateManager.getDailyMetricsByDate(today);

		this.stateManager.emitNewDailyMetrics(today, {
			date: today,
			timeMetrics: {
				sessions: Math.max(1, currentDailyMetrics.timeMetrics.sessions),
				activeMinutes:
					this.sessionBaseActiveMinutes + this.calculator.getActiveMinutes(),
			},
		});

		if (rolledOver) {
			const totalWords = this.stateManager.getVaultMetricsState().volume.snapshot.totalWords;
			this.stateManager.emitNewState(this.buildDerivedVaultPatch(totalWords));
		}
	}

	private ensureActiveSessionDate(today: string): boolean {
		if (this.activeSessionDate === null) {
			const current = this.stateManager.getDailyMetricsByDate(today);
			this.activeSessionDate = today;
			this.sessionBaseActiveMinutes = current.timeMetrics.activeMinutes;
			return false;
		}

		if (this.activeSessionDate === today) {
			return false;
		}

		this.calculator.resetSessionActiveTime();
		const nextDayMetrics = this.stateManager.getDailyMetricsByDate(today);
		this.activeSessionDate = today;
		this.sessionBaseActiveMinutes = nextDayMetrics.timeMetrics.activeMinutes;
		return true;
	}

	private applyDailyContentDelta(
		deltaWords: number,
		deltaCharacters: number,
		deltaSentences: number
	): void {
		if (deltaWords === 0 && deltaCharacters === 0 && deltaSentences === 0) {
			return;
		}

		const today = toLocalDateKey(new Date());
		this.ensureActiveSessionDate(today);
		const currentDaily = this.stateManager.getDailyMetricsByDate(today);

		this.stateManager.emitNewDailyMetrics(today, {
			date: today,
			words: Math.max(0, currentDaily.words + deltaWords),
			characters: Math.max(0, currentDaily.characters + deltaCharacters),
			sentences: Math.max(0, currentDaily.sentences + deltaSentences),
			timeMetrics: {
				...currentDaily.timeMetrics,
				sessions: Math.max(1, currentDaily.timeMetrics.sessions),
			},
		});
	}

	private buildDerivedVaultPatch(
		totalWords: number
	): Pick<VaultMetrics, "estimates" | "streak" | "storageValues"> {
		return {
			estimates: this.calculator.getDerivedEstimatesFromTotalWords(totalWords, "all"),
			streak: this.calculator.getStreakMetricsSync("all"),
			storageValues: this.calculator.getStorageValuesMetricsSync("all"),
		};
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
			await this.estimatesLoad("all");
			return;
		}

		const currentVolume = this.stateManager.getVaultMetricsState().volume;
		const previousOrphanCount = previousFileMetrics.isOrphanFile ? 1 : 0;
		const updatedOrphanCount = updatedFileMetrics.isOrphanFile ? 1 : 0;
		const deltaWords = updatedFileMetrics.words - previousFileMetrics.words;
		const deltaCharacters =
			updatedFileMetrics.characters - previousFileMetrics.characters;
		const deltaSentences =
			updatedFileMetrics.sentences - previousFileMetrics.sentences;

		const totalWords = Math.max(0,
			currentVolume.snapshot.totalWords + deltaWords
		);

		this.applyDailyContentDelta(deltaWords, deltaCharacters, deltaSentences);

		this.stateManager.emitNewState({
			volume: {
				...currentVolume,
				snapshot: {
					totalCharacters: Math.max(0, currentVolume.snapshot.totalCharacters
							+ deltaCharacters),
					totalWords,
					totalSentences: Math.max(0, currentVolume.snapshot.totalSentences
							+ deltaSentences),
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
			},
			...this.buildDerivedVaultPatch(totalWords),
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

			this.applyDailyContentDelta(
				fileMetrics.words,
				fileMetrics.characters,
				fileMetrics.sentences
			);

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
				},
				...this.buildDerivedVaultPatch(totalWords),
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
				await this.estimatesLoad("all");
				return;
			}

			const currentVolume = this.stateManager.getVaultMetricsState().volume;
			const totalWords = Math.max(0, currentVolume.snapshot.totalWords - cachedFileMetrics.words);
			const totalMarkdownFiles = Math.max(0, currentVolume.totalMarkdownFiles - 1);

			const today = toLocalDateKey(new Date());
			const createdDate = file.stat.ctime > 0
				? toLocalDateKey(new Date(file.stat.ctime))
				: null;
			if (createdDate === today) {
				this.applyDailyContentDelta(
					-cachedFileMetrics.words,
					-cachedFileMetrics.characters,
					-cachedFileMetrics.sentences
				);
			}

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
				},
				...this.buildDerivedVaultPatch(totalWords),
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
		if (!VaultService.isMarkdownNote(file)) {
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
	 * (tags, active folder, recent files, and orphan counts) for Markdown files
	 * inside the selected range.
	 */
	async refreshMetadataMetrics(range: TimeRange): Promise<void> {
		await this.enqueueMutation(async () => {
			if (!this.vaultInitialized) {
				return;
			}

			const relevantFiles = this.vaultService.getFilesByRange(range);
			let totalOrphansFiles = 0;

			for (const file of relevantFiles) {
				const isOrphan = this.vaultService.isOrphanFile(file);
				if (isOrphan) {
					totalOrphansFiles++;
				}
				this.stateManager.updateCachedOrphanStatus(file.path, isOrphan);
			}

			const currentVolume = this.stateManager.getVaultMetricsState().volume;
			const appearsMetrics = await this.calculator.getAppearsMetrics(range);

			this.stateManager.emitNewState({
				volume: {
					...currentVolume,
					totalOrphansFiles,
				},
				appears: appearsMetrics,
			});
		});
	}

	async vaultLoad(range: TimeRange) {
		await this.enqueueMutation(async () => {
			const files = this.vaultService.getFilesByRange(range);

			if (range === "all") {
				this.stateManager.clearFileCache();
			}

			const filesStats = await Promise.all(files.map(async (file) => {
				const stats = await this.calculator.getFileMetrics(file);
				this.stateManager.setFileCache(file.path, stats);
				return stats;
			}));

			if (range === "all") {
				this.vaultInitialized = true;
			}

			const volumeMetrics = this.calculator.buildVolumeMetricsFromFiles(filesStats);
			const estimatesMetrics = this.calculator.getDerivedEstimatesFromTotalWords(
				volumeMetrics.snapshot.totalWords,
				range
			);

			const metricLoads = [
				["volume", Promise.resolve().then(() => {
					this.stateManager.emitNewState({ volume: volumeMetrics });
				})],
				["estimates", Promise.resolve().then(() => {
					this.stateManager.emitNewState({ estimates: estimatesMetrics });
				})],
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
