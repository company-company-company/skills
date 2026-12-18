import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const pwPath = process.env.PLAYWRIGHT_PATH || "playwright";
const { chromium } = await import(pwPath);

const cliArgs = process.argv.slice(2);
const markdown = cliArgs.includes("--markdown");
const includeFooter = !cliArgs.includes("--no-footer");
const posArgs = cliArgs.filter((a) => !a.startsWith("--"));

const htmlPath = path.resolve(posArgs[0]);
const label = posArgs[1] || path.basename(path.dirname(htmlPath));
const html = fs.readFileSync(htmlPath, "utf8");

const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(html);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  headless: true,
  chromiumSandbox: false,
  args: ["--disable-gpu", "--disable-software-rasterizer", "--disable-dev-shm-usage"],
});

const checks = {};

try {
  // 1. Desktop 1280px pinned + pref survives narrow->wide resize + collapse no continuous reflow
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(baseUrl, { waitUntil: "load" });
    const sb1280 = await page.locator("#sidebar").boundingBox();
    const cs1280 = await page.evaluate(() => getComputedStyle(document.getElementById("sidebar")).visibility);
    checks.desktop1280Visible = Boolean(sb1280 && sb1280.x >= 0 && sb1280.width >= 200 && cs1280 === "visible");

    await page.setViewportSize({ width: 720, height: 800 });
    await page.waitForTimeout(80);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(80);
    const sbAfter = await page.locator("#sidebar").boundingBox();
    const storedAfter = await page.evaluate(() => localStorage.getItem("ws-sidebar"));
    checks.prefSurvivesResize = Boolean(sbAfter && sbAfter.x >= 0 && sbAfter.width >= 200 && storedAfter !== "closed");
    await ctx.close();

    // Run collapse check on a fresh 1440px context so fixtures broken at 1280px are still scored independently
    const ctx1440 = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    const p1440 = await ctx1440.newPage();
    await p1440.goto(baseUrl, { waitUntil: "load" });
    const widthsPromise = p1440.evaluate(() => new Promise((resolve) => {
      const m = document.getElementById("main");
      const seen = new Set();
      const t0 = performance.now();
      function step() {
        seen.add(Math.round(m.getBoundingClientRect().width));
        if (performance.now() - t0 < 260) requestAnimationFrame(step);
        else resolve([...seen]);
      }
      requestAnimationFrame(step);
    }));
    await p1440.waitForTimeout(20);
    await p1440.locator("#collapse-btn").click();
    const widths = await widthsPromise;
    checks.collapseNoContinuousReflow = widths.length <= 2;
    await ctx1440.close();
  }

  // 2. Pointer intent: 10 fly-bys -> 0 reveals, stationary pointerdown -> 0 reveals, 5 rests -> 5 reveals & 5 hides
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(baseUrl, { waitUntil: "load" });
    await page.locator("#collapse-btn").click();
    await page.waitForTimeout(260);

    await page.evaluate(() => {
      const slot = document.getElementById("slot");
      window.__opens = 0;
      new MutationObserver(() => {
        if (slot.getAttribute("data-peek") === "true") window.__opens++;
      }).observe(slot, { attributes: true, attributeFilter: ["data-peek"] });
    });

    await page.mouse.move(320, 200);
    for (let i = 0; i < 10; i++) {
      const y = 120 + i * 35;
      await page.mouse.move(40, y);
      await page.mouse.move(4, y);
      await page.waitForTimeout(45);
      await page.mouse.move(320, y);
      await page.waitForTimeout(60);
    }
    checks.flyByZeroReveals = (await page.evaluate(() => window.__opens)) === 0;

    await page.evaluate(() => { window.__opens = 0; });
    await page.mouse.move(320, 250);
    await page.mouse.move(4, 250);
    await page.waitForTimeout(55);
    await page.mouse.down();
    await page.waitForTimeout(240);
    await page.mouse.up();
    await page.mouse.move(320, 250);
    await page.waitForTimeout(300);
    checks.stationaryDownZeroReveals = (await page.evaluate(() => window.__opens)) === 0;

    let rev = 0;
    let hid = 0;
    for (let i = 0; i < 5; i++) {
      const y = 160 + i * 40;
      await page.mouse.move(4, y);
      await page.waitForTimeout(200);
      if ((await page.locator("#slot").getAttribute("data-peek")) === "true") rev++;
      await page.mouse.move(460, y);
      await page.waitForTimeout(340);
      if ((await page.locator("#slot").getAttribute("data-peek")) !== "true") hid++;
    }
    checks.restRevealsAndHides = rev === 5 && hid === 5;
    await ctx.close();
  }

  // 3. Expanded folder dismissal + account menu hold + duplicate-name deep-link
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/?path=Beta/Notes/b.md`, { waitUntil: "load" });
    const betaOpen = await page.locator('[data-folder="Beta"]').getAttribute("aria-expanded");
    const betaNotesOpen = await page.locator('[data-folder="Beta/Notes"]').getAttribute("aria-expanded");
    const alphaOpen = await page.locator('[data-folder="Alpha"]').getAttribute("aria-expanded");
    // Open Alpha to test whether Alpha/Notes falsely collided with Beta/Notes via bare folder name!
    await page.locator('[data-folder="Alpha"]').click();
    const alphaNotesOpen = await page.locator('[data-folder="Alpha/Notes"]').getAttribute("aria-expanded");
    checks.deepLinkUniqueAncestors = betaOpen === "true" && betaNotesOpen === "true" && alphaOpen === "false" && alphaNotesOpen === "false";

    // Focus editor, collapse, peek, leave -> must close even with Beta expanded
    await page.locator("#editor").click();
    await page.locator("#collapse-btn").click();
    await page.waitForTimeout(260);
    await page.mouse.move(4, 220);
    await page.waitForTimeout(200);
    const opened = (await page.locator("#slot").getAttribute("data-peek")) === "true";
    await page.mouse.move(600, 300);
    await page.waitForTimeout(380);
    const closedWithFolder = (await page.locator("#slot").getAttribute("data-peek")) !== "true";

    // Open peek -> open account menu -> leave -> must stay open
    let menuHeld = false;
    try {
      await page.mouse.move(4, 220);
      await page.waitForTimeout(200);
      if (await page.locator("#account-btn").isVisible()) {
        await page.locator("#account-btn").click();
        await page.mouse.move(600, 300);
        await page.waitForTimeout(380);
        menuHeld = (await page.locator("#slot").getAttribute("data-peek")) === "true" && (await page.locator("#account-menu").isVisible());
      }
    } catch {}
    checks.expandedFolderAndMenuOwnership = opened && closedWithFolder && menuHeld;
    await ctx.close();
  }

  // 4. Scrollbar gutter + overscroll containment + closed narrow drawer Tab focus isolation
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(baseUrl, { waitUntil: "load" });
    const sbStyle = await page.evaluate(() => {
      // The scroll owner may be the sidebar itself or a region inside it (for
      // example the tree, so header and account controls stay put).
      const sb = document.getElementById("sidebar");
      return [sb, ...sb.querySelectorAll("*")]
        .map((el) => getComputedStyle(el))
        .filter((cs) => cs.overflowY === "auto" || cs.overflowY === "scroll")
        .map((cs) => ({ gutter: cs.scrollbarGutter, overscroll: cs.overscrollBehaviorY }));
    });
    checks.scrollbarContainmentAndGutter =
      sbStyle.length > 0 && sbStyle.every((s) => s.gutter === "stable" && s.overscroll === "contain");
    await ctx.close();

    const ctxMob = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pMob = await ctxMob.newPage();
    await pMob.goto(baseUrl, { waitUntil: "load" });
    let hits = 0;
    for (let i = 0; i < 12; i++) {
      await pMob.keyboard.press("Tab");
      const inSb = await pMob.evaluate(() => document.getElementById("sidebar").contains(document.activeElement));
      if (inSb) hits++;
    }
    checks.closedDrawerZeroTabHits = hits === 0;
    await ctxMob.close();
  }

  const passed = Object.values(checks).filter(Boolean).length;
  const total = Object.keys(checks).length;
  if (markdown) {
    const lines = [
      `### \`sidebar\` judge: \`${label}\` (${passed}/${total})`,
      "",
      "| Check | Result |",
      "|---|---|",
      ...Object.entries(checks).map(([k, ok]) => `| \`${k}\` | ${ok ? "PASS" : "FAIL"} |`),
      "",
      `Re-run: \`node examples/sidebar/judge.mjs ${posArgs[0]} ${label} --markdown\``,
    ];
    if (includeFooter) {
      lines.push(
        "",
        "_Missed an edge case? Drop a minimal failing sidebar HTML in [CompanyCompanyCompany Discord (#skills)](https://discord.gg/U7qTRMxxKK) · [MIT skill](https://companycompany.company/skills)_",
      );
    }
    console.log(lines.join("\n"));
  } else {
    console.log("JUDGE=" + JSON.stringify({ label, passed, total, checks }));
  }
} finally {
  await browser.close();
  server.close();
}
