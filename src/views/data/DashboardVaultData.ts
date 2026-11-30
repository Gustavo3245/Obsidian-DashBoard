import { TFile } from "obsidian";
import { FileMetrics } from "models/FileMetrics";

export interface DashboardFileTypeMetric {
	type: "markdown" | "canvas" | "excalidraw" | "other";
	percentage: number;
}

export interface DashboardTopFolder {
	path: string;
	fileCount: number;
}

export interface DashboardTopNote {
	name: string;
	path: string;
	characterCount: number;
}

export interface DashboardModifiedFile {
	name: string;
	path: string;
	timestamp: number;
}

export function getDashboardFileTypes(files: TFile[]): DashboardFileTypeMetric[] {
	const counts = {
		markdown: 0,
		canvas: 0,
		excalidraw: 0,
		other: 0,
	};

	for (const file of files) {
		const lowerName = file.name.toLowerCase();

		if (lowerName.endsWith(".excalidraw.md")) {
			counts.excalidraw++;
		} else if (file.extension.toLowerCase() === "md") {
			counts.markdown++;
		} else if (file.extension.toLowerCase() === "canvas") {
			counts.canvas++;
		} else {
			counts.other++;
		}
	}

	const totalFiles = files.length;
	const types: DashboardFileTypeMetric["type"][] = [
		"markdown", "canvas", "excalidraw", "other",
	];
	return types.map((type) => {
		const count = counts[type];
		return {
			type,
			percentage: totalFiles > 0 ? (count / totalFiles) * 100 : 0,
		};
	});
}

export function getDashboardTopFolders(
	files: TFile[],
	limit = 5
): DashboardTopFolder[] {
	const folderCounts = new Map<string, number>();

	for (const file of files) {
		let folder = file.parent;

		while (folder && !folder.isRoot()) {
			folderCounts.set(
				folder.path,
				(folderCounts.get(folder.path) ?? 0) + 1
			);
			folder = folder.parent;
		}
	}

	return [...folderCounts.entries()]
		.map(([path, fileCount]) => ({ path, fileCount }))
		.sort((first, second) =>
			second.fileCount - first.fileCount
			|| first.path.localeCompare(second.path)
		)
		.slice(0, Math.max(0, limit));
}

export function getDashboardTopNotes(
	files: Iterable<FileMetrics>,
	limit = 5
): DashboardTopNote[] {
	return [...files]
		.map((file) => ({
			name: file.name.replace(/\.md$/i, ""),
			path: file.path,
			characterCount: Math.max(0, file.characters),
		}))
		.sort((first, second) =>
			second.characterCount - first.characterCount
			|| first.path.localeCompare(second.path)
		)
		.slice(0, Math.max(0, limit));
}

export function getDashboardLastModifiedFiles(
	files: TFile[],
	limit = 3
): DashboardModifiedFile[] {
	return files
		.map((file) => ({
			name: file.basename,
			path: file.path,
			timestamp: file.stat.mtime,
		}))
		.sort((first, second) =>
			second.timestamp - first.timestamp
			|| first.path.localeCompare(second.path)
		)
		.slice(0, Math.max(0, limit));
}
