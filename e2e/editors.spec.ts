import { expect, test, type Locator, type Page } from "@playwright/test";

import { signInAs } from "./support/auth";
import { readFirestoreDoc, readRtdb, TEST_USERS } from "./support/emulator";

type Json = Record<string, unknown>;

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Editor flows change shared data, so they run once.");
});

async function openEditor(page: Page, path: string) {
  await signInAs(page, TEST_USERS.owner, path);
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeVisible();
}

async function publish(page: Page, label: string) {
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText(`${label} published.`, { exact: false }).first()).toBeVisible();
}

async function toggle(page: Page, label: string, on: boolean) {
  await page.getByRole("switch", { name: `Show ${label} on the website` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: on ? "Turn on" : "Turn off" }).click();
  await expect(page.getByText(`${label} turned ${on ? "on" : "off"}.`).first()).toBeVisible();
}

async function pickTrack(page: Page, dialog: Locator, option: string) {
  await dialog.getByRole("combobox", { name: "Track" }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

function rows(page: Page) {
  return page.getByRole("list").filter({ has: page.getByRole("button", { name: /^Reorder / }) }).first();
}

test("team: add, edit, reorder, delete, fix a link and publish", async ({ page }) => {
  await openEditor(page, "/community/team");
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();

  await page.getByRole("button", { name: "Add member" }).click();
  const dialog = page.getByRole("dialog", { name: "Add member" });
  await dialog.getByLabel("Name").fill("Ada Lovelace");
  await dialog.getByRole("radio", { name: "Organizer" }).click();
  await dialog.getByLabel("Role and company").fill("Analyst @Engines");
  await dialog.getByRole("textbox", { name: "Profile picture URL" }).fill("https://ik.imagekit.io/gdgsiliguri1/teams/ada.png");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Edit Sourav Das" }).click();
  const edit = page.getByRole("dialog", { name: "Edit member" });
  await edit.getByLabel("Role and company").fill("Engineering Manager @AppyPies");
  await edit.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: "Edit Debajyoti Sarkar" }).click();
  const twitter = page.getByRole("dialog").getByRole("textbox", { name: "X / Twitter" });
  await twitter.fill("Twitter.com/debuisalive");
  await twitter.blur();
  await page.getByRole("dialog").getByRole("button", { name: "Fix it" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const announcer = page.locator('[id^="DndLiveRegion"]').first();
  await page.getByRole("button", { name: "Reorder Debajit Mallick" }).focus();
  await page.keyboard.press("Space");
  await expect(announcer).toContainText("Position 1 of 20.");
  await page.keyboard.press("ArrowDown");
  await expect(announcer).toContainText("Position 2 of 20.");
  await page.keyboard.press("Space");
  await expect(announcer).toContainText("Dropped at position 2");
  await expect(rows(page).getByRole("listitem").nth(0)).toContainText("Sourav Das");

  await page.getByRole("button", { name: "More actions for Rounak Pramanik" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved. The live site is unchanged.").first()).toBeVisible();
  expect(await readFirestoreDoc("team/ada-lovelace")).toBeNull();

  await publish(page, "Team");
  expect(await readFirestoreDoc("team/ada-lovelace")).toMatchObject({
    name: "Ada Lovelace",
    role: "organizer",
    headline: "Analyst @Engines",
    photo: { url: "https://ik.imagekit.io/gdgsiliguri1/teams/ada.png", alt: "Ada Lovelace" },
    active: true,
  });
  expect(await readFirestoreDoc("team/rounak-pramanik")).toBeNull();
  expect(((await readFirestoreDoc("team/debajyoti-sarkar"))?.links as Json).x).toBe("https://Twitter.com/debuisalive");

  const live = (await readRtdb("teams/data")) as Json[];
  expect(live).toHaveLength(19);
  expect(live.slice(0, 4).map((member) => member.name)).toEqual(["Sourav Das", "Debajit Mallick", "Avirup Basu", "Ada Lovelace"]);
  expect(live[0].description).toBe("Engineering Manager @AppyPies");
  const home = (await readFirestoreDoc("bundles/home")) as { team: Json[] };
  expect(home.team.map((member) => member.id)).toContain("ada-lovelace");
  await expect(page.getByText("version 2")).toBeVisible();
});

test("community faq: a new question needs both fields and publishes", async ({ page }) => {
  await openEditor(page, "/community/faq");
  await page.getByRole("button", { name: "Add question" }).click();
  const dialog = page.getByRole("dialog", { name: "Add question" });
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByText("Question is required")).toBeVisible();
  await dialog.getByLabel("Question").fill("Is there parking at the venue?");
  await dialog.getByLabel("Answer").fill("Yes, free parking is available.");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await publish(page, "Community FAQ");
  await expect(page.getByRole("region", { name: "Unpublished changes" })).toBeHidden();
  const live = (await readRtdb("home/gdgFAQs/data")) as Json[];
  expect(live.at(-1)).toEqual({ question: "Is there parking at the venue?", answer: "Yes, free parking is available." });
  const home = (await readFirestoreDoc("bundles/home")) as { faqs: Json[] };
  expect(home.faqs.at(-1)).toMatchObject({ question: "Is there parking at the venue?" });

  await page.getByRole("button", { name: "More actions for Is there parking at the venue?" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Delete Is there parking at the venue?");
  await expect(page.getByRole("alertdialog")).not.toContainText("??");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
});

test("sponsors: move a 2025 sponsor to another tier, then hide them", async ({ page }) => {
  await openEditor(page, "/events/devfest-2025/sponsors");
  await page.getByRole("tab", { name: /Gold/ }).click();
  await page.getByRole("button", { name: "More actions for Rise in" }).click();
  await page.getByRole("menuitem", { name: "Move to Silver" }).click();
  await expect(page.getByRole("tab", { name: "Silver (1)" })).toBeVisible();
  await publish(page, "DevFest Siliguri 2025 · Sponsors");
  const bundle = (await readFirestoreDoc("bundles/edition-2025")) as { sponsors: Json[] };
  expect(bundle.sponsors.filter((sponsor) => sponsor.tier === "silver").map((sponsor) => sponsor.name)).toEqual(["Rise in"]);
  const legacy = (await readRtdb("sponsors")) as { gold: Json[] };
  expect(legacy.gold.map((sponsor) => sponsor.sponsorName)).toContain("Rise in");

  await toggle(page, "DevFest Siliguri 2025 · Sponsors", false);
  await expect
    .poll(async () => ((await readFirestoreDoc("bundles/edition-2025")) as { sponsors: Json[] }).sponsors)
    .toEqual([]);
});

test("agenda: speakers and a session for 2026 reach the old app's schedule", async ({ page }) => {
  await openEditor(page, "/events/devfest-2026/speakers");
  for (const name of ["Ada Speaker", "Grace Speaker"]) {
    const first = name.split(" ")[0];
    await page.getByRole("button", { name: "Add speaker" }).click();
    const dialog = page.getByRole("dialog", { name: "Add speaker" });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByLabel("Headline").fill(`${first} @Engines`);
    await dialog.getByRole("textbox", { name: "Photo URL" }).fill(`https://ik.imagekit.io/gdgsiliguri1/speakers/${first}.png`);
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  await publish(page, "DevFest Siliguri 2026 · Speakers");

  await page.goto("/events/devfest-2026/schedule");
  await page.getByRole("button", { name: "Add agenda item" }).click();
  const dialog = page.getByRole("dialog", { name: "Add agenda item" });
  await dialog.getByLabel("Title").fill("Opening keynote");
  await dialog.getByRole("textbox", { name: "Starts" }).fill("10:00 AM");
  await dialog.getByRole("textbox", { name: "Ends" }).fill("10:45 AM");
  await expect(dialog.getByText("45 minutes")).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "This is a session with speakers" })).toBeChecked();
  for (const name of ["Ada Speaker", "Grace Speaker"]) {
    await dialog.getByRole("combobox", { name: "Speakers" }).click();
    await page.getByRole("option", { name }).click();
  }
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toBeHidden();
  await publish(page, "DevFest Siliguri 2026 · Agenda");

  await toggle(page, "DevFest Siliguri 2026 · Agenda", true);
  await expect.poll(() => readRtdb("schedule/enabled")).toBe(true);
  const [slot] = (await readRtdb("schedule/data")) as Json[];
  expect(slot).toEqual({
    startTime: "10:00 AM",
    endTime: "10:45 AM",
    durationInMins: "45",
    timeZone: "IST",
    title: "Opening keynote",
    subTitle: "Ada Speaker, Grace Speaker",
    image: "https://ik.imagekit.io/gdgsiliguri1/speakers/Ada.png",
  });
  const bundle = (await readFirestoreDoc("bundles/edition-2026")) as { sessions: { id: string; speakers: Json[] }[] };
  expect(bundle.sessions[0]).toMatchObject({ id: "opening-keynote-1000" });
  expect(bundle.sessions[0].speakers.map((speaker) => speaker.id)).toEqual(["ada-speaker", "grace-speaker"]);
});

test("speakers: a track can be added, changed and removed, and optional text cleared", async ({ page }) => {
  await openEditor(page, "/events/devfest-2026/details");
  await page.getByRole("tab", { name: "Tracks" }).click();
  for (const [label, color] of [["Cloud Track", "#4285F4"], ["Web Track", "#34A853"]]) {
    await page.getByRole("button", { name: "Add track" }).click();
    const dialog = page.getByRole("dialog", { name: "Add track" });
    await dialog.getByLabel("Track name").fill(label);
    await dialog.getByRole("textbox", { name: "Colour", exact: true }).fill(color);
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  await publish(page, "DevFest Siliguri 2026 · Details");

  await page.goto("/events/devfest-2026/speakers");
  await page.getByRole("button", { name: "Add speaker" }).click();
  const added = page.getByRole("dialog", { name: "Add speaker" });
  await added.getByLabel("Name").fill("Tracy Speaker");
  await added.getByLabel("Headline").fill("Temporary headline");
  await added.getByRole("textbox", { name: "Photo URL" }).fill("https://ik.imagekit.io/gdgsiliguri1/speakers/Tracy.png");
  await pickTrack(page, added, "Cloud Track");
  await added.getByRole("button", { name: "Add", exact: true }).click();
  await expect(added).toBeHidden();
  await publish(page, "DevFest Siliguri 2026 · Speakers");
  expect(await readFirestoreDoc("events/devfest-2026/speakers/tracy-speaker")).toMatchObject({ trackId: "cloud-track" });

  const editTracy = async () => {
    await page.getByRole("button", { name: "Edit Tracy Speaker" }).click();
    return page.getByRole("dialog", { name: "Edit speaker" });
  };
  const trackOf = (dialog: Locator) => dialog.getByRole("combobox", { name: "Track" });

  let dialog = await editTracy();
  await pickTrack(page, dialog, "Web Track");
  await expect(trackOf(dialog)).toHaveText(/Web Track/);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();

  dialog = await editTracy();
  await expect(trackOf(dialog)).toHaveText(/Web Track/);
  await pickTrack(page, dialog, "No track");
  await expect(trackOf(dialog)).toHaveText(/No track/);
  await dialog.getByLabel("Headline").fill("");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();

  dialog = await editTracy();
  await expect(trackOf(dialog)).toHaveText(/No track/);
  await expect(dialog.getByLabel("Headline")).toHaveValue("");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();

  await publish(page, "DevFest Siliguri 2026 · Speakers");
  await expect
    .poll(async () => {
      const saved = await readFirestoreDoc("events/devfest-2026/speakers/tracy-speaker");
      return { name: saved?.name, hasTrack: "trackId" in (saved ?? {}), hasHeadline: "headline" in (saved ?? {}) };
    })
    .toEqual({ name: "Tracy Speaker", hasTrack: false, hasHeadline: false });
});

test("event: edit the venue and publish the event details", async ({ page }) => {
  await openEditor(page, "/events/devfest-2026/details");
  await page.getByRole("tab", { name: "Venue" }).click();
  await page.getByRole("main").getByLabel("Venue name").fill("Siliguri Convention Centre");
  await page.getByRole("tab", { name: "Perks and notes" }).click();
  await page.getByRole("textbox", { name: "Perk 1" }).fill("Hands-on workshops for everyone");
  await publish(page, "DevFest Siliguri 2026 · Details");
  expect(((await readFirestoreDoc("events/devfest-2026"))?.venue as Json).name).toBe("Siliguri Convention Centre");
  const live = (await readRtdb("eventDetails")) as Record<string, Json>;
  expect(live.eventVenue.name).toBe("Siliguri Convention Centre");
  expect((live.perks.data as string[])[0]).toBe("Hands-on workshops for everyone");
  expect(live.eventDateTime).toBe("2026-11-14 08:00:00.000");
  expect(live.eventMode).toBe(true);
});

async function createEvent(page: Page, values: { type: string; title: string; date: string; from?: string }) {
  await signInAs(page, TEST_USERS.owner, "/events");
  await page.getByRole("button", { name: "New event…" }).click();
  const dialog = page.getByRole("dialog", { name: "New event" });
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: values.type, exact: true }).click();
  await dialog.getByLabel("Title").fill(values.title);
  await dialog.getByRole("textbox", { name: "Date" }).fill(values.date);
  await dialog.getByRole("textbox", { name: "Date" }).blur();
  if (values.from) {
    await dialog.getByRole("combobox", { name: "Copy details from" }).click();
    await page.getByRole("option", { name: values.from, exact: true }).click();
  }
  await dialog.getByRole("button", { name: "Create" }).click();
}

test("events: a meetup gets a plain page and reaches the old app's events list", async ({ page }) => {
  expect(await readRtdb("events")).toEqual({ enabled: false });
  await createEvent(page, { type: "Build with AI", title: "Build with AI Siliguri", date: "2026-12-20" });
  await expect(page).toHaveURL("/events/build-with-ai-siliguri-2026/details");
  await expect(page.getByRole("navigation", { name: "Event parts" }).getByRole("link", { name: "Speakers" })).toBeVisible();
  expect(await readFirestoreDoc("events/build-with-ai-siliguri-2026")).toBeNull();

  await page.getByRole("main").getByLabel("Tagline or theme").fill("Hands-on with Gemini");
  await page.getByRole("tab", { name: "Venue" }).click();
  await page.getByRole("main").getByRole("switch", { name: "Online event" }).click();
  await publish(page, "Build with AI Siliguri · Details");
  expect(await readFirestoreDoc("events/build-with-ai-siliguri-2026")).toMatchObject({
    type: "build-with-ai",
    tagline: "Hands-on with Gemini",
    online: true,
  });
  const listed = (await readFirestoreDoc("bundles/events")) as { items: Json[] };
  expect(listed.items.map((event) => event.id)).toContain("build-with-ai-siliguri-2026");
  const eventPage = (await readFirestoreDoc("bundles/event-build-with-ai-siliguri-2026")) as { sponsors: Json[] };
  expect(eventPage.sponsors).toEqual([]);

  const legacy = (await readRtdb("events")) as { enabled: boolean; data: Json[] };
  expect(legacy.enabled).toBe(false);
  expect(legacy.data[0]).toMatchObject({
    id: "build-with-ai-siliguri-2026",
    name: "Build with AI Siliguri",
    tagline: "Hands-on with Gemini",
    eventDate: "2026-12-20",
  });
});

test("events: a new DevFest stays off the old app until it is featured", async ({ page }) => {
  await createEvent(page, {
    type: "DevFest",
    title: "DevFest Siliguri 2027",
    date: "2027-11-13",
    from: "DevFest Siliguri 2026",
  });
  await expect(page).toHaveURL("/events/devfest-siliguri-2027/details");
  expect(await readFirestoreDoc("events/devfest-siliguri-2027")).toBeNull();

  await page.getByRole("main").getByLabel("Tagline or theme").fill("Build for Bharat");
  await page.getByRole("main").getByLabel("Summary").fill("The biggest developer festival in North Bengal.");
  await publish(page, "DevFest Siliguri 2027 · Details");
  expect(await readFirestoreDoc("bundles/edition-2027")).toMatchObject({ edition: { year: 2027, theme: "Build for Bharat" } });
  expect(await readRtdb("eventDetails/eventDateTime")).toBe("2026-11-14 08:00:00.000");

  async function feature(title: string) {
    await page.getByRole("combobox", { name: "Featured event" }).click();
    await page.getByRole("option", { name: title }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Feature" }).click();
    await publish(page, "Site");
  }

  await page.goto("/settings/site");
  await feature("DevFest Siliguri 2027");
  await expect.poll(() => readRtdb("eventDetails/eventDateTime")).toBe("2027-11-13 09:00:00.000");
  expect(await readRtdb("schedule")).toEqual({ enabled: false });
  const site = (await readFirestoreDoc("bundles/site")) as { featured: { event: Json } };
  expect(site.featured.event).toMatchObject({ id: "devfest-siliguri-2027" });

  await feature("DevFest Siliguri 2026");
  await expect.poll(() => readRtdb("eventDetails/eventDateTime")).toBe("2026-11-14 08:00:00.000");
});

test("events: old DevFest links open the matching event", async ({ page }) => {
  await signInAs(page, TEST_USERS.owner, "/events");
  await page.goto("/devfest/2025/speakers");
  await expect(page).toHaveURL("/events/devfest-2025/speakers");
  await page.goto("/community/events");
  await expect(page).toHaveURL("/events");
  await expect(page.getByRole("main").getByRole("link", { name: "DevFest Siliguri 2026" })).toBeVisible();
});

test("leaving with unsaved changes asks first", async ({ page }) => {
  await openEditor(page, "/community/reviews");
  await page.getByRole("button", { name: "More actions for" }).first().click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Dashboard" }).click();
  const guard = page.getByRole("alertdialog", { name: "Leave without saving?" });
  await expect(guard).toBeVisible();
  await guard.getByRole("button", { name: "Cancel" }).click();
  await expect(page).toHaveURL("/community/reviews");
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard", exact: true }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Dashboard" }).click();
  await expect(page).toHaveURL("/");
});

test("a shown section cannot be emptied until it is turned off", async ({ page }) => {
  await openEditor(page, "/events/devfest-2026/faq");
  const count = await rows(page).getByRole("listitem").count();
  for (let index = 0; index < count; index += 1) {
    await page.getByRole("button", { name: /^More actions for/ }).first().click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  }
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Turn it off before removing the last item.", { exact: false }).first()).toBeVisible();

  await toggle(page, "DevFest Siliguri 2026 · FAQ", false);
  await publish(page, "DevFest Siliguri 2026 · FAQ");
  expect(await readRtdb("FAQs")).toEqual({ enabled: false });
});

test("event details: loading an older version shows it in the form", async ({ page }) => {
  await openEditor(page, "/devfest/2026/event");
  const theme = page.getByRole("main").getByLabel("Theme");
  const before = await theme.inputValue();
  await theme.fill("Restore check");
  await publish(page, "2026 · Event");
  await page.reload();
  await expect(theme).toHaveValue("Restore check");

  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("listitem").filter({ hasText: "Version 1" }).getByRole("button", { name: "Load into draft" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Load" }).click();
  await expect(page.getByText("Version 1 loaded into the draft.", { exact: false }).first()).toBeVisible();

  await expect(theme).toHaveValue(before);
  await publish(page, "2026 · Event");
  expect(((await readFirestoreDoc("editions/2026")) as Json).theme ?? "").toBe(before);
});
