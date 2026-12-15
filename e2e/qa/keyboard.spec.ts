import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1440, height: 900 } });

const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      name: (el.getAttribute("aria-label") || el.textContent || "").trim(),
      visible: r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth,
      ring: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0,
    };
  });

const openDialog = (page: Page) => page.locator('[role="dialog"].panel--open');

test.beforeEach(async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator(".rack-nav button").first().waitFor({ state: "attached" });
});

test("Tab visits only visible controls, each with a focus ring, then leaves the page", async ({ page }) => {
  const stops: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const el = await focused(page);
    if (!el) break;
    expect(el.visible, `${el.name} is a Tab stop you cannot see`).toBe(true);
    expect(el.ring, `${el.name} shows no focus ring`).toBe(true);
    stops.push(el.name);
  }
  expect(stops).toEqual(["Console", "github", "linkedin", "resume", "Mute ambient audio", "contact"]);
});

test("the project list is one Tab stop that arrow keys move through", async ({ page }) => {
  const buttons = page.locator(".rack-nav button");
  const count = await buttons.count();
  await page.keyboard.press("Tab");
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(buttons.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(buttons.nth(count - 1)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(buttons.nth(count - 1)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(buttons.first()).toBeFocused();
  await page.keyboard.press("Tab");
  expect((await focused(page))?.name).toBe("github");
});

test("a project opens from the list, arrows page through racks, Escape returns to the list", async ({ page }) => {
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowRight");
  const entryName = ((await page.locator(".rack-nav button:focus").textContent()) ?? "").trim();
  await page.keyboard.press("Enter");

  const title = openDialog(page).locator("h2");
  await expect(title).toHaveText(entryName);
  await expect(title).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await expect(title).not.toHaveText(entryName);
  await page.keyboard.press("ArrowLeft");
  await expect(title).toHaveText(entryName);

  await page.keyboard.press("Escape");
  await expect(openDialog(page)).toHaveCount(0);
  await expect(page.locator(".rack-nav button", { hasText: entryName })).toBeFocused();
});

test("arrows page racks after a rack is opened with the mouse", async ({ page }) => {
  await page.locator(".rack-nav button", { hasText: "EconOS" }).dispatchEvent("click");
  const title = openDialog(page).locator("h2");
  await expect(title).toHaveText("EconOS");
  await expect(title).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(title).not.toHaveText("EconOS");
  await page.keyboard.press("ArrowLeft");
  await expect(title).toHaveText("EconOS");
});

test("arrows page racks while a port key has focus, and the port key follows", async ({ page }) => {
  await page.locator(".rack-nav button", { hasText: "EconOS" }).dispatchEvent("click");
  const dialog = openDialog(page);
  const title = dialog.locator("h2");
  await expect(title).toBeFocused();
  const litPort = dialog.locator('.kvm-port[aria-current="true"]');
  await litPort.focus();
  await expect(litPort).toBeFocused();
  const firstLabel = await litPort.getAttribute("aria-label");

  await page.keyboard.press("ArrowRight");
  await expect(title).not.toHaveText("EconOS");
  await expect(litPort).not.toHaveAttribute("aria-label", firstLabel ?? "");
  await expect(dialog.locator('.kvm-port[tabindex="0"]')).toHaveCount(1);
  await expect(dialog.locator('.kvm-port[tabindex="0"]')).toHaveAttribute("aria-current", "true");

  await page.keyboard.press("ArrowLeft");
  await expect(title).toHaveText("EconOS");
});

test("the console opens from the keyboard", async ({ page }) => {
  await page.keyboard.press("Tab");
  await expect(page.locator(".rack-nav button").first()).toHaveText("Console");
  await page.keyboard.press("Enter");
  await expect(openDialog(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(openDialog(page)).toHaveCount(0);
});

test("the hidden text mirror adds no Tab stops", async ({ page }) => {
  const stops = await page.evaluate(
    () =>
      Array.from(document.querySelectorAll("main.sr-only :is(a, summary)")).filter(
        (el) => el.getAttribute("tabindex") !== "-1",
      ).length,
  );
  expect(stops).toBe(0);
});
