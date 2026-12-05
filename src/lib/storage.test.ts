import { beforeEach, describe, expect, it } from "vitest";
import {
  addApp,
  deleteAllData,
  deleteApp,
  exportAllData,
  getAllApps,
  importData,
  reorderAppsTransaction,
  updateApp,
} from "@/lib/storage";
import { validateImportPayload } from "@/lib/validation";

describe("storage module (IndexedDB + localStorage)", () => {
  beforeEach(async () => {
    await deleteAllData();
  });

  it("persists apps, updates, reorders in a single transaction, and deletes", async () => {
    const a = await addApp({ name: "One", url: "one.example", openMode: "new-tab" });
    const b = await addApp({ name: "Two", url: "two.example", openMode: "standalone" });

    let all = await getAllApps();
    expect(all.map((x) => `${x.name}:${x.position}`)).toEqual(["One:0", "Two:1"]);

    const updatedA = await updateApp(a.id, { name: "One Updated" });
    await reorderAppsTransaction([b, updatedA]);

    all = await getAllApps();
    expect(all.map((x) => `${x.id}:${x.position}`)).toEqual([`${b.id}:0`, `${a.id}:1`]);

    await deleteApp(b.id);
    all = await getAllApps();
    expect(all).toHaveLength(1);
    expect(all[0].name).toBe("One Updated");
    expect(all[0].position).toBe(0);
  });

  it("exports and merges backups while skipping duplicate URLs", async () => {
    await addApp({ name: "GitHub", url: "https://github.com", openMode: "new-tab" });
    const exported = await exportAllData();
    expect(exported.apps).toHaveLength(1);

    const parsed = validateImportPayload({
      app: "zenith",
      version: 1,
      apps: [
        { id: "dup", name: "GitHub Dup", url: "https://github.com/", openMode: "new-tab", position: 0 },
        { id: "new", name: "Linear", url: "https://linear.app", openMode: "standalone", position: 1 },
      ],
    });
    expect(parsed.valid).toBe(true);

    const mergeResult = await importData(parsed.payload!, "merge");
    expect(mergeResult.addedCount).toBe(1);
    expect(mergeResult.skippedCount).toBe(1);

    const all = await getAllApps();
    expect(all.map((a) => a.name)).toEqual(["GitHub", "Linear"]);
  });
});
