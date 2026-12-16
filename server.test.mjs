import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

async function findAvailablePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve, reject) => {
    probe.close((error) => error ? reject(error) : resolve());
  });
  return port;
}

async function waitForServer(url, child) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) throw new Error("O servidor de teste encerrou antes de iniciar.");
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("O servidor de teste não iniciou.");
}

test("serializa gravações centralizadas simultâneas sem corromper os dados", async () => {
  const tempDirectory = await mkdtemp(path.join(os.tmpdir(), "case-server-test-"));
  let child;
  try {
    await copyFile(fileURLToPath(new URL("./server.mjs", import.meta.url)), path.join(tempDirectory, "server.mjs"));
    await writeFile(path.join(tempDirectory, "case-data.json"), JSON.stringify({ version: 2, original: true }));
    const port = await findAvailablePort();
    const url = `http://127.0.0.1:${port}/api/data`;
    child = spawn(process.execPath, [path.join(tempDirectory, "server.mjs")], {
      env: { ...process.env, HOST: "127.0.0.1", PORT: String(port) },
      stdio: "ignore",
    });
    await waitForServer(url, child);

    const results = await Promise.all(Array.from({ length: 32 }, (_, sequence) =>
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sequence }),
      }).then(async (response) => ({ ok: response.ok, body: await response.json() }))
    ));
    assert.ok(results.every((result) => result.ok && result.body.saved));
    const saved = JSON.parse(await readFile(path.join(tempDirectory, "case-data.json"), "utf8"));
    assert.equal(saved.original, true);
    assert.ok(Number.isInteger(saved.sequence) && saved.sequence >= 0 && saved.sequence < results.length);
  } finally {
    if (child && child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
    await rm(tempDirectory, { recursive: true, force: true });
  }
});
