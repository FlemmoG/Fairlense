/**
 * npm run offline-check — rehearses the Wi-Fi-off case against a production server.
 * Start it first:  npm run build && FAIRLENS_OFFLINE=1 npx next start -p 3672
 * Plays all four screens and fails on any request that leaves localhost, any AI verdict that was not
 * served from the on-disk cache, and any page error.
 */
import puppeteer from "puppeteer-core";

const URL_ = process.argv[2] ?? "http://localhost:3672";
const CHROME = process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--use-gl=angle", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080 });
const external: string[] = [];
const verdicts: { cached?: boolean; status: number }[] = [];
const errors: string[] = [];
page.on("request", (r) => {
  const u = new URL(r.url());
  if (!["localhost", "127.0.0.1"].includes(u.hostname) && u.protocol !== "data:" && u.protocol !== "blob:") external.push(r.url());
});
page.on("response", async (r) => {
  if (r.url().endsWith("/api/verify")) verdicts.push({ status: r.status(), cached: (await r.json().catch(() => ({}))).cached });
});
page.on("pageerror", (e) => errors.push(String(e)));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const press = async (k: string, n = 1, gap = 150) => {
  for (let i = 0; i < n; i++) {
    await page.keyboard.press(k as never);
    await wait(gap);
  }
};

await page.goto(URL_, { waitUntil: "networkidle0" });
// one → per recruiter line; wait until the line and the candidate's reply have finished playing
for (let i = 0; i < 8; i++) {
  await press("ArrowRight");
  await wait(600);
  await page.waitForFunction(() => !document.querySelector(".animate-pulse.bg-lens"), { timeout: 30_000 });
  await wait(1800);
}
await wait(2500);
const flags = await page.$$eval("div", (ds) => new Set(ds.map((d) => d.textContent?.match(/Flag #(\d{4})/)?.[1]).filter(Boolean)).size);
await press("2");
await wait(2500);
await press("ArrowRight", 5, 1500);
await press("3");
await wait(1500);
await press("ArrowRight", 3, 800);
await press("4");
await wait(2500);
await browser.close();

const uncached = verdicts.filter((v) => v.status !== 200 || !v.cached);
console.log(`AI verdicts: ${verdicts.length} (${verdicts.length - uncached.length} from cache) · flags on screen: ${flags} · external requests: ${external.length} · page errors: ${errors.length}`);
external.forEach((u) => console.log("  external:", u));
errors.forEach((e) => console.log("  error:", e.slice(0, 300)));
const ok = !external.length && !uncached.length && !errors.length && verdicts.length === 8 && flags >= 4;
console.log(ok ? "OFFLINE CHECK PASSED: the scripted demo needs no network." : "OFFLINE CHECK FAILED");
process.exit(ok ? 0 : 1);
