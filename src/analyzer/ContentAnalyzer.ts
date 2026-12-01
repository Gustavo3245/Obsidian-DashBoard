export interface ContentMetrics {
	characters: number;
	words: number;
	sentences: number;
}

export class ContentAnalyzer {
	private static removeFrontmatter(content: string): string {
		return content
			.replace(/^\uFEFF/, "")
			.replace(
				/^---[ \t]*\r?\n(?:---[ \t]*(?:\r?\n|$)|[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$))/,
				""
			);
	}

	/**
	 * Strip Obsidian comments, raw URLs, embeds, and pure Markdown syntax markers
	 * while preserving visible link labels, wikilink aliases, and prose text.
	 */
	private static normalizeMarkdownText(content: string): string {
		return this.removeFrontmatter(content)
			.replace(/%%[\s\S]*?%%/g, " ")
			.replace(/<!--[\s\S]*?-->/g, " ")
			.replace(/^[ \t]*(?:```|~~~)[^\r\n]*$/gm, "")
			.replace(/data:[^\s)]+/gi, " ")
			.replace(/!\[\[[^\]]*\]\]/g, " ")
			.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
			.replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, "$1")
			.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
			.replace(/https?:\/\/[^\s<>()]+/gi, " ")
			.replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
			.replace(/^[ \t]*>[ \t]?/gm, "")
			.replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+\[[ xX]\][ \t]+/gm, "")
			.replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, "")
			.replace(/^[ \t]*\|?(?:[ \t]*:?-{3,}:?[ \t]*\|)+[ \t]*$/gm, "")
			.replace(/[*_~`]+/g, "");
	}

	static analyze(content: string): ContentMetrics {
		const normalizedContent = this.normalizeMarkdownText(content);

		return {
			characters: normalizedContent.replace(/\s/gu, "").length,
			words: normalizedContent.match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu)?.length ?? 0,
			sentences: normalizedContent
				.split(/[.!?]+(?:\s|$)|\r?\n+/u)
				.filter((sentence) => /[\p{L}\p{N}]/u.test(sentence))
				.length,
		};
	}
}
