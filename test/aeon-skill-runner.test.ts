import { describe, it, expect, vi, afterEach } from "vitest";
import {
  dispatchAeonSkill,
  fetchAeonSkillRuns,
  SKILL_RUNNER_WORKFLOW_FILES,
} from "@/lib/integrations/aeon";

afterEach(() => vi.unstubAllGlobals());

function run(id: number, updatedAt: string, name = "Skill Runner") {
  return {
    id,
    run_number: id,
    name,
    status: "completed",
    conclusion: "success",
    html_url: `https://github.com/o/r/actions/runs/${id}`,
    created_at: updatedAt,
    run_started_at: updatedAt,
    updated_at: updatedAt,
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// Route a stubbed fetch by workflow file; missing file -> 404.
function stubRuns(byFile: Record<string, ReturnType<typeof run>[]>) {
  const calls: string[] = [];
  const mock = vi.fn(async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const file = url.match(/workflows\/([^/]+)\/runs/)?.[1] ?? "";
    const runs = byFile[file];
    if (!runs) return json({ message: "Not Found" }, 404);
    return json({ total_count: runs.length, workflow_runs: runs });
  });
  vi.stubGlobal("fetch", mock);
  return calls;
}

describe("fetchAeonSkillRuns", () => {
  it("reads both the new and the legacy runner file", async () => {
    const calls = stubRuns({ "diel-cloud.yml": [], "aeon.yml": [] });
    await fetchAeonSkillRuns("aeonfun/diel-cloud", 10, 1);
    expect(SKILL_RUNNER_WORKFLOW_FILES).toEqual(["diel-cloud.yml", "aeon.yml"]);
    expect(calls.some((u) => u.includes("/workflows/diel-cloud.yml/runs"))).toBe(true);
    expect(calls.some((u) => u.includes("/workflows/aeon.yml/runs"))).toBe(true);
  });

  it("merges runs from both files newest first", async () => {
    stubRuns({
      "diel-cloud.yml": [run(3, "2026-12-14T10:00:00Z"), run(1, "2026-12-12T10:00:00Z")],
      "aeon.yml": [run(2, "2026-12-13T10:00:00Z")],
    });
    const { items, hasMore } = await fetchAeonSkillRuns("aeonfun/aeon", 10, 1);
    expect(items.map((i) => i.id)).toEqual(["aeon-run-3", "aeon-run-2", "aeon-run-1"]);
    expect(hasMore).toBe(false);
  });

  it("works with only the legacy aeon.yml", async () => {
    stubRuns({ "aeon.yml": [run(7, "2026-12-14T10:00:00Z")] });
    const { items } = await fetchAeonSkillRuns("someone/aeon", 10, 1);
    expect(items.map((i) => i.id)).toEqual(["aeon-run-7"]);
  });

  it("works with only diel-cloud.yml", async () => {
    stubRuns({ "diel-cloud.yml": [run(8, "2026-12-14T10:00:00Z")] });
    const { items } = await fetchAeonSkillRuns("someone/diel-cloud", 10, 1);
    expect(items.map((i) => i.id)).toEqual(["aeon-run-8"]);
  });

  it("returns an empty feed when neither file exists", async () => {
    stubRuns({});
    expect(await fetchAeonSkillRuns("o/r", 10, 1)).toEqual({ items: [], hasMore: false });
  });

  it("never lists the same run twice", async () => {
    stubRuns({
      "diel-cloud.yml": [run(5, "2026-12-14T10:00:00Z")],
      "aeon.yml": [run(5, "2026-12-14T10:00:00Z")],
    });
    const { items } = await fetchAeonSkillRuns("o/r", 10, 1);
    expect(items).toHaveLength(1);
  });

  it("reports more pages when either file has more", async () => {
    const many = Array.from({ length: 12 }, (_, i) => run(100 + i, "2026-12-01T00:00:00Z"));
    const mock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("diel-cloud.yml")) {
        return json({ total_count: 12, workflow_runs: many.slice(0, 10) });
      }
      return json({ total_count: 0, workflow_runs: [] });
    });
    vi.stubGlobal("fetch", mock);
    const { hasMore } = await fetchAeonSkillRuns("o/r", 10, 1);
    expect(hasMore).toBe(true);
  });
});

describe("dispatchAeonSkill", () => {
  it("dispatches diel-cloud.yml when it exists", async () => {
    const calls: { url: string; body: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        calls.push({ url: String(input), body: String(init?.body ?? "") });
        return new Response(null, { status: 204 });
      }),
    );
    const res = await dispatchAeonSkill("aeonfun/diel-cloud", "digest", {
      inputs: { var: "x" },
    });
    expect(res.workflowFile).toBe("diel-cloud.yml");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain(
      "/repos/aeonfun/diel-cloud/actions/workflows/diel-cloud.yml/dispatches",
    );
    expect(JSON.parse(calls[0].body)).toEqual({
      ref: "main",
      inputs: { var: "x", skill: "digest" },
    });
  });

  it("falls back to aeon.yml on 404", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("diel-cloud.yml")) return json({ message: "Not Found" }, 404);
        return new Response(null, { status: 204 });
      }),
    );
    const res = await dispatchAeonSkill("aeonfun/aeon", "digest");
    expect(res.workflowFile).toBe("aeon.yml");
    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain("/workflows/aeon.yml/dispatches");
  });

  it("does not fall back on other errors", async () => {
    const mock = vi.fn(async () => json({ message: "Bad credentials" }, 401));
    vi.stubGlobal("fetch", mock);
    await expect(dispatchAeonSkill("o/r", "digest")).rejects.toThrow(/GitHub 401/);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("errors when neither runner file exists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ message: "Not Found" }, 404)),
    );
    await expect(dispatchAeonSkill("o/r", "digest")).rejects.toThrow(/No Skill Runner workflow/);
  });
});
