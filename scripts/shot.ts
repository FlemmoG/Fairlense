/**
 * Screenshots at projector size (1920×1080) with scripted key presses.
 *   node --import tsx scripts/shot.ts out.png "1,ArrowRight*4,wait:3000"
 * Steps: a key name (optionally *N), "wait:ms", "click:<css>", "type:<text>" (| = comma). Used for the README screenshots too.
 */
import puppeteer from "puppeteer-core";

const [out = "shot.png", steps = "", url = "http://localhost:3671"] = process.argv.slice(2);
const CHROME = process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--window-size=1920,1080", "--use-gl=angle", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
const [vw, vh] = (process.env.VIEWPORT ?? "1920x1080").split("x").map(Number);
await page.setViewport({ width: vw, height: vh, deviceScaleFactor: 1 });
page.on("pageerror", (e) => console.error("pageerror:", e));
page.on("console", (m) => m.type() === "error" && console.error("console:", m.text()));
await page.goto(url, { waitUntil: "networkidle0", timeout: 120_000 });
await new Promise((r) => setTimeout(r, 800));
for (const raw of steps.split(",").map((x) => x.trim()).filter(Boolean)) {
  if (raw.startsWith("wait:")) await new Promise((r) => setTimeout(r, Number(raw.slice(5))));
  else if (raw.startsWith("click:")) await page.click(raw.slice(6));
  else if (raw.startsWith("type:")) {
    await page.click("input");
    await page.keyboard.type(raw.slice(5).replaceAll("|", ","));
    await page.keyboard.press("Enter");
  }
  else {
    const [key, times = "1"] = raw.split("*");
    for (let i = 0; i < Number(times); i++) {
      await page.keyboard.press(key as never);
      await new Promise((r) => setTimeout(r, 120));
    }
  }
}
await page.screenshot({ path: out });
await browser.close();
console.log(out);
