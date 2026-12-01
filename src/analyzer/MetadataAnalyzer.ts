import { TFile, getAllTags, App } from "obsidian";
import { tagType } from "models/value_objects/TagType";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

interface NormalizedTagBucket {
	displayName: string;
	count: number;
}

export class MetadataAnalyzer {
	constructor(
		private app: App
	) {}

	/**
	 * Extract normalized tag strings from frontmatter supporting both
	 * `tags` and singular `tag` keys, as arrays or comma/whitespace-separated strings.
	 */
	private extractFrontMatterTags(frontmatter: unknown): string[] {
		if (!isRecord(frontmatter)) {
			return [];
		}

		const rawSources = [frontmatter.tags, frontmatter.tag];
		const extracted: string[] = [];

		for (const raw of rawSources) {
			if (raw === undefined || raw === null) {
				continue;
			}

			const entries = Array.isArray(raw) ? raw : [raw];
			for (const entry of entries) {
				if (typeof entry !== "string") {
					continue;
				}

				for (const token of entry.split(/[\s,]+/u)) {
					const trimmed = token.trim();
					if (trimmed.length === 0) {
						continue;
					}
					extracted.push(trimmed.startsWith("#") ? trimmed : `#${trimmed}`);
				}
			}
		}

		return extracted;
	}

	/**
	 * Aggregate tag counts case-insensitively while preserving a deterministic
	 * display casing for each normalized tag.
	 */
	private aggregateTagCounts(rawTags: Iterable<string>): Record<string, number> {
		const buckets = new Map<string, NormalizedTagBucket>();

		for (const rawTag of rawTags) {
			const normalized = rawTag.startsWith("#") ? rawTag : `#${rawTag}`;
			const key = normalized.toLowerCase();
			const existing = buckets.get(key);

			if (existing) {
				existing.count++;
			} else {
				buckets.set(key, { displayName: normalized, count: 1 });
			}
		}

		const counts: Record<string, number> = {};
		for (const bucket of buckets.values()) {
			counts[bucket.displayName] = bucket.count;
		}
		return counts;
	}

	/**
	 * Return a case-insensitive tag count map across all content and frontmatter.
	 */
	getTagCountsInAllContent(files: TFile[]): Record<string, number> {
		const allTags: string[] = [];

		for (const file of files) {
			const cache = this.app.metadataCache.getFileCache(file);
			const fileTags = cache ? getAllTags(cache) : null;

			if (fileTags) {
				allTags.push(...fileTags);
			}
		}

		return this.aggregateTagCounts(allTags);
	}

	/**
	 * Return a case-insensitive tag count map for frontmatter tags only.
	 */
	getTagCountsInFrontMatter(files: TFile[]): Record<string, number> {
		const frontMatterTags: string[] = [];

		for (const file of files) {
			const cache = this.app.metadataCache.getFileCache(file);
			frontMatterTags.push(...this.extractFrontMatterTags(cache?.frontmatter));
		}

		return this.aggregateTagCounts(frontMatterTags);
	}

	/**
	 * Return the most used tag across all content and frontmatter (case-insensitive).
	 */
	getMostAppearsTagInAllContent(files: TFile[]): tagType | string {
		return this.selectTagByCount(this.getTagCountsInAllContent(files), "most");
	}

	/**
	 * Return the least used tag across all content and frontmatter (case-insensitive).
	 */
	getMinorAppearsTagInAllContent(files: TFile[]): tagType | string {
		return this.selectTagByCount(this.getTagCountsInAllContent(files), "least");
	}

	/**
	 * Return the most used frontmatter tag (case-insensitive).
	 */
	getMostAppearsTagInFrontMatter(files: TFile[]): tagType | string {
		return this.selectTagByCount(this.getTagCountsInFrontMatter(files), "most");
	}

	/**
	 * Return the least used frontmatter tag (case-insensitive).
	 */
	getMinorAppearsTagInFrontMatter(files: TFile[]): tagType | string {
		return this.selectTagByCount(this.getTagCountsInFrontMatter(files), "least");
	}

	/** Select a tag without converting the typed count record into untyped tuples. */
	private selectTagByCount(
		tagCount: Record<string, number>,
		preference: "most" | "least"
	): tagType | string {
		let selectedName: string | null = null;
		let selectedCount: number | null = null;

		for (const name of Object.keys(tagCount)) {
			const count = tagCount[name];
			if (count === undefined) {
				continue;
			}

			const isBetterMatch = selectedCount === null
				|| (preference === "most" ? count > selectedCount : count < selectedCount)
				|| (count === selectedCount
					&& name.toLowerCase().localeCompare((selectedName ?? "").toLowerCase()) < 0);

			if (isBetterMatch) {
				selectedName = name;
				selectedCount = count;
			}
		}

		return selectedName !== null && selectedCount !== null
			? { name: selectedName, count: selectedCount }
			: "Nothing but Wind";
	}

	/**
	 * Return the count of unique tags across all content and frontmatter.
	 * Comparison is case-insensitive (`#study` and `#Study` count as one tag).
	 */
	getTotalUniqueTags(files: TFile[]): number {
		if (!files || files.length === 0) {
			return 0;
		}

		return Object.keys(this.getTagCountsInAllContent(files)).length;
	}

	/**
	 * Return whether a file is an orphan (no tags, outgoing links, or resolved backlinks).
	 */
	isOrphanFile(file: TFile): boolean {
		const cache = this.app.metadataCache.getFileCache(file);
		const hasFrontmatterTags = this.extractFrontMatterTags(cache?.frontmatter).length > 0;
		const hasTags = (cache?.tags?.length ?? 0) > 0 || hasFrontmatterTags;
		const hasOutlinks = (cache?.links?.length ?? 0) > 0;

		const backlinks = this.app.metadataCache.resolvedLinks;
		let hasInlinks = false;

		for (const sourcePath in backlinks) {
			if (backlinks[sourcePath]?.[file.path]) {
				hasInlinks = true;
				break;
			}
		}

		return !hasTags && !hasOutlinks && !hasInlinks;
	}
}
