# Send Apple Health steps to Olympic with an iPhone Shortcut

Olympic's dashboard stopped getting phone data around 2026-08-22, so steps, outdoor distance
and active calories have read zero since then. This sets up a free iOS Shortcuts automation
that sends each day's totals to Olympic's existing ingest endpoint every night. It replaces (or
backs up) Health Auto Export. The data goes where it always has: Olympic's database, through
`POST /api/health/ingest`. Nothing is written to this repo.

Steps also earn points in todo-dashboard's wins scheme, which reads them back from the public
`GET /api/steps` (see todo-dashboard `docs/daily-picks.md`, "Steps").

Takes about 15 minutes, all on the iPhone.

## 1. Get a fresh ingest secret

This also rotates the leaked secret (BLOCKED.md, N2).

1. On the iPhone, open `https://olympic.evanappel.me/login` and sign in with Face ID.
2. Go to **Settings → Health Ingest → Regenerate secret**, and copy the new value.
3. If Health Auto Export is still installed and you want to keep it, paste the new value into its
   Olympic automation too (`Authorization: Bearer <new secret>`). The old secret stops working at
   once.

Keep the secret out of notes, chats and tickets. Don't share the shortcut later either: a shared
shortcut carries its headers, secret included.

## 2. Build the automation

Do this on the iPhone: the Mac's Shortcuts app has no Health actions.

Shortcuts app → **Automation** tab → **+** → **Time of Day**.

- Time: **11:45 PM**, **Daily**, **Run Immediately** (turn off "Notify When Run" if you like).
- Tap **Next** → **New Blank Automation** (newer iOS: **New Shortcut**, which opens an editor
  with the time trigger at the top). Add these actions in order, searching for each by name at
  the bottom of the editor.
- In each *Find Health Samples*, the date filter is **Start Date** → **is today** (tap "is in the
  last" to change it). Don't add a "Value is …" filter: Value is the number itself. Turn
  **Fill Missing** off.
- To put a variable into a field, delete any placeholder word, tap **Select Variable**, and tap
  the small blue output label under the action you want. A real variable shows as a colored
  bubble; a typed word is just text.

**Steps**

1. **Find Health Samples** — tap the filter: **Type is Steps**, add **Start Date is Today**. If
   the action shows **Group By**, set it to **Day**.
2. **Calculate Statistics** — **Sum** of *Health Samples*.
3. **Set Variable** — name it `Steps`.

**Distance**

4. **Find Health Samples** — **Type is Walking + Running Distance**, **Start Date is Today**
   (Group By **Day** if offered).
5. **Calculate Statistics** — **Sum**.
6. **Set Variable** — `Miles`.

**Calories**

7. **Find Health Samples** — **Type is Active Energy**, **Start Date is Today** (Group By **Day**
   if offered).
8. **Calculate Statistics** — **Sum**.
9. **Set Variable** — `Calories`.

**Send it**

10. **Date** — the action named just "Date"; it outputs the current date.
11. **Format Date** — input: the *Date* from step 10 (a colored bubble, not the grey "Current
    Date" placeholder, which leaves the date empty). Date Format **Custom**, format string
    `yyyy-MM-dd`. Its output is *Formatted Date*; use that wherever `[Day]` appears below.
12. **Text** — type this, inserting the variables where the brackets are (long-press → *Select
    Variable*, or tap the variable bar above the keyboard):

    ```json
    {"metrics":[
      {"name":"step_count","units":"count","data":[{"date":"[Day]","qty":[Steps]}]},
      {"name":"walking_running_distance","units":"mi","data":[{"date":"[Day]","qty":[Miles]}]},
      {"name":"active_energy","units":"kcal","data":[{"date":"[Day]","qty":[Calories]}]}
    ]}
    ```

    `[Day]` sits inside quotes; the three numbers don't.
13. **Get Contents of URL** — URL `https://olympic.evanappel.me/api/health/ingest`. Expand
    **Show More**:
    - Method: **POST**
    - Headers: `Authorization` = `Bearer <the secret from step 1>`, and
      `Content-Type` = `application/json`
    - Request Body: **File**, and pick the *Text* from step 12.
14. **Show Content** (older iOS: *Show Result*) — *Contents of URL*, for testing. Delete it once
    the test passes, or the nightly run will pop it up; a **Show Notification** with the same
    content is the quieter option if you want to see each night's answer.

Tap **Done**.

## 3. Test it once

Open the automation and tap the **play** button at the bottom of the editor.

- **Good:** the result is `{"dailyMetricsUpserted":1,"workoutsUpserted":0}`, and the dashboard's
  *Today* card shows the same steps as the Health app.
- **`401`:** the `Authorization` header is wrong. It must be `Bearer`, one space, then the secret.
- **`400 invalid_input`:** a number didn't come through as a plain number (for example `8,123`).
  Add a **Round Number** action (Ones place) after each *Calculate Statistics*, then retry.
- **Blank reply, dashboard still 0:** add a *Show Content* of the *Text* above *Get Contents of
  URL* and run again. `"date":""` means the Format Date input isn't a real date (step 11).
- **Steps about double the Health app's figure:** the Watch and iPhone both counted. Make sure
  Group By is **Day** in each *Find Health Samples*.

Running it again the same day is safe: it overwrites that day with the latest totals.

## 4. Fill the gap since August (optional)

The Shortcut only sends from today on. To backfill 2026-08-22 to now, export everything from the
Health app (profile picture → **Export All Health Data**) and upload the zip on Olympic's
**Settings → Apple Health import**. Re-importing is safe; daily totals are upserted by date.

## Notes

- The automation sends one total per day, at 11:45 PM. Steps walked after that land in the next
  night's run only if you run it by hand; the next morning's points read whatever arrived.
- iOS can skip a time-of-day automation, for example when the phone is off or out of battery.
  A missed day stays at zero until the Apple Health import (step 4) fills it.
