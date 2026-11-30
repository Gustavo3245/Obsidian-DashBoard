import { Notice, Workspace } from "obsidian";
import { Logger } from "utils/Logger";
import { DASHBOARD_VIEW_TYPE } from "views/config/DashboardLayoutConfig";

let dashboardOpenPromise: Promise<void> | null = null;

/**
 * Open or reveal the Dynamic Dashboard view in the left sidebar.
 * Concurrent calls share the same in-flight promise.
 */
export function openDashboardView(workspace: Workspace): Promise<void> {
	if (dashboardOpenPromise) {
		return dashboardOpenPromise;
	}

	dashboardOpenPromise = revealDashboardView(workspace)
		.catch((error: unknown) => {
			Logger.lifecycle("dashboard view opening failed", {
				error: error instanceof Error ? error.message : String(error),
			});
			new Notice("Could not open the dynamic dashboard.");
		})
		.finally(() => {
			dashboardOpenPromise = null;
		});

	return dashboardOpenPromise;
}

async function revealDashboardView(workspace: Workspace): Promise<void> {
	const existingLeaf = workspace.getLeavesOfType(DASHBOARD_VIEW_TYPE)[0];
	const leaf = existingLeaf
		?? workspace.getLeftLeaf(false)
		?? workspace.getLeaf("tab");

	if (!existingLeaf) {
		await leaf.setViewState({
			type: DASHBOARD_VIEW_TYPE,
			active: true,
		});
	}

	if (typeof workspace.revealLeaf === "function") {
		await workspace.revealLeaf(leaf);
		return;
	}

	workspace.setActiveLeaf(leaf, { focus: true });
}
