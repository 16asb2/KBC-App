# Changelog

All notable changes to KBC Scheduler are documented here.

---

## [Unreleased] — 2026-12-23, legal names for staff only

### Changed
- **Only supervisors, admins and the member themselves can see a legal name.** It moved off the member record every member can read into a document of its own. The Members tab, the desk's member picker and the admin panel still show it to staff; a member sees their own on their profile.
- **Everyone is shown by their preferred name.** Members without one were given the first word of their legal name. Setup, the desk's *Add New Member* and the admin panel fill it in the same way when left blank. The Google account name is no longer stored or shown.
- **Past sign-in book entries show preferred names,** for the climber and for the supervisor who confirmed them.
- **Finding a returning member at setup** now asks the database for the exact name typed, instead of downloading every member's record to search it.

### Security
- The rules refuse a legal name or a Google account name on the member record anyone can read, and let a member look up others' legal names only by typing one exactly.

## [Unreleased] — 2026-12-22, Log Book by day, one wall per boulder

### Changed
- **The Log Book is grouped by day,** one box per day, and each climb shows as its boulder's card line: number, name, wall, tape and grade. Tap it to edit the climb, ✕ to delete it.
- **A boulder is on one wall.** Picking a wall replaces the last one. Boulders saved with two keep them until edited.
- **Boulder cards read *Tape: Black*,** with the label first again.

## [Unreleased] — 2026-12-22, one-line boulder cards, open editing

### Changed
- **A boulder card is two lines.** The first holds the number, name, walls (as coloured YW/BW/… tags), tape colour and a small block in the grade's colour, marked where the average vote sits in it, all at one size. The second has your sent or tried status, likes and climbs, then Project, Like and Log. The setter is shown on the boulder's own page.
- **Community badges** on a boulder's page come after the grade, one per line.
- **Any member can edit any boulder's details:** number, name, tape, setter, walls, setter grade and setter badges. Every edit is in the activity log. Adding and removing boulders, and removing other people's votes, are unchanged. The database checks the values are sensible (a whole number, a tape colour of up to 40 characters, known walls, and so on).

## [Unreleased] — 2026-12-22, lighter boulder cards

### Changed
- **Boulder cards show only the average grade.** The bar is grey apart from the band the average lands in, with a mark at the average, and the card spells out *Tape:* and *Grade:*. A boulder's own page keeps the full bar, and is still where members vote.
- **Badges are words, not icons.** A boulder's page and the Log Book list them as text, and every badge picker, the filter's included, is a dropdown with a checkbox on each line. Boulder cards no longer show badges.

## [Unreleased] — 2026-12-22, KBC-only Log Book

### Changed
- **The Log Book holds KBC climbs only.** Climbs are logged from a boulder in the Boulders tab; the Log Book lists, filters, sorts, edits and deletes them, and its summary charts KBC grades.

### Removed
- **Logging climbs outside KBC:** the location picker, adding your own gyms and crags with their areas and V, Font and YDS grades, and the Log Book's own *Log Climb* button. Climbs already logged elsewhere, and the locations and problems behind them, are deleted by `scripts/clear-retired-data.mjs`.
- **Photos and stars on climbs.** The stored ones are deleted by the same script.

### Security
- **The database refuses the removed kinds of data,** so an old copy of the app can't keep adding them: climbs outside KBC, climbing locations, personal problems, and photos on boulders or climbs. What is left can still be read and deleted by its owner.

## [Unreleased] — 2026-12-22, simpler boulders

### Changed
- **Adding or editing a boulder is shorter.** The walls are a row of six buttons in their own colours (YW, BW, GW, CL, CM, CR) instead of the floor plan, and the filter screen and a boulder's details use them too. Setter badges are a dropdown with a checkbox on each line. The tape colour is typed in rather than picked from a list. The setter box starts empty.
- **The next boulder number comes from the list on screen.** Opening the form no longer downloads the whole season again. It can still be changed, and numbers may skip.

### Removed
- **Boulder photos and list icons.** Every icon was stored on its boulder, so the Boulders tab downloaded all of them each time it opened. The stored pictures are deleted by `scripts/clear-retired-data.mjs`. Photos on logged climbs stay.
- **The private star rating on boulders,** in a boulder's details and when logging a climb on one. Saved ratings are deleted by the same script.

### Fixed
- **Two boulders can no longer be saved with the same number** when two people add them at once. The form checks the database again just before saving, rather than only the list it was opened with.

## [Unreleased] — 2026-12-21, calendar changes checked by the server

### Security
- **The old calendar key handout is gone.** The Worker kept answering the app's former request for a Google Calendar key that could write, so copies of the app opened before the switch kept working. Anyone signed in could still ask it for one. It now answers that request with *not found*.
- **Members can no longer edit the calendar behind the app's back.** To show the schedule, the app used to fetch a Google Calendar key that could also write, and every signed-in member got one. The rules on who may change what were checked by the app alone, so a member who copied the key out of their browser could edit or delete anything on the calendar. Now the key never leaves the Worker: the app asks it for each change, and the Worker checks the member's role from their record and applies the same rules before making it. The old way of getting a key stays on briefly, so copies of the app opened before this update keep working, and is then removed.

## [Unreleased] — 2026-12-21, admin panel

### Added
- **Activity tab in the admin panel.** A table of every change made in the member app and in the panel: when, who, what, to whom, and the details. It covers sign-ins, purchases, punches and passes, calendar entries, member records, waivers, boulders, and climb logs. It can be searched, filtered by date and exported to CSV. Only admins can read it, and nobody can edit or delete an entry. Private details such as phone numbers are named, never quoted, and climbs outside KBC and boulder ratings are recorded without saying which. It starts empty: changes made before this aren't in it.

### Changed
- **The admin panel is for admins only.** Supervisors could sign in to it too. Now only admins and the KBC master account can.

### Security
- **Text written by members can no longer run code in the admin panel.** Names, notes and other stored text were put on the page as they were, so a member could save a name containing a script and have it run as whichever admin opened the Sign-In Book, Purchases or an import preview. Every value is now shown as plain text, on every screen, and a test feeds hostile text to each one.
- **A member's record can't tick its own Admin box.** The *Roles to review* note is stored where the member can write it, and it pre-ticked the role boxes when an admin opened them, so saving an unrelated edit could have made that member an admin. The boxes now only ever show the roles someone has, the note is shown as text, and granting a role asks for confirmation.
- **Waiver links open only if they are ordinary secure links.** A member could have stored one that ran code when an admin clicked it.
- **Members can only sign themselves in.** The database accepted a sign-in book entry from any member about anyone, so someone bypassing the app could sign in or record a purchase under another name. A member's entry must now be about themselves, under their own name, dated today, and awaiting confirmation unless it records a purchase. Supervisors and admins can still sign anyone in.
- **Boulder comments can only be posted as yourself.** The database accepted a comment under any name, and let members change the name on their own comments afterwards. A comment must now carry its author's own account and name, and can't be edited once posted. Members can still delete their own, and supervisors and admins can delete any.
- **Members can change only their own like and grade vote on a boulder.** Someone bypassing the app could change everyone's, along with the boulder's tape colour, its number and who it was added by.
- **A logged climb can't be moved to someone else's account.** A member bypassing the app could change who one of their own climbs belonged to, so it counted as another member's. The same is now refused for climb photos, saved climbing locations and personal problems.
- **A grade vote saved with a climb must be on the scale.** A member bypassing the app could record an impossible one, enough to decide alone where the boulder lands in the Boulders tab's grade filter and sorting.
- **CSV exports can't carry formulas.** Text that a spreadsheet would run is marked as text.
- **The panel can't be embedded in another site,** where an admin could be tricked into clicking its buttons, and browsers now always check for its latest version.

### Fixed
- **The grade filter and sorting on the Boulders tab match the grade shown.** They ignored the votes cast on the boulder itself, so one shown as Pink might not come up under Pink, and one with only members' votes never came up at all.
- **Voting on a grade no longer erases other people's votes.** Voting saved the whole list as it was when the page loaded, so any vote cast since then was lost. Only your own vote is sent now, and likes work the same way.

## [Unreleased] — 2026-12-20, iPhone fixes

### Fixed
- **The app updates itself when it's reopened.** It only checked for a new version when started from scratch, and an app on an iPhone's home screen is resumed far more often than started, so it could stay on an old build for days. That's what sent members back through setup after the private-details change: the old build looked for the emergency contact and waivers where they used to be. It now checks every time it comes back to the foreground, and reloads onto the new build if there is one.
- **No more frosted white strip at the top on iPhones.** The page background was left white, and iOS colours the area under the status bar from it. The background is now dark, the home-screen app runs full screen with a dark status bar, and every screen starts below the status bar. The status bar is solid black rather than translucent: with a translucent one the header ran underneath it, and iOS faded it out. A home-screen app picks this up only once it is removed and added again.
- **The header is no longer blurred in the iPhone home-screen app.** iOS fades a band about 25 points tall just below the status bar in home-screen apps, and the header's logo and title sat in it. The installed app now leaves that band empty; Safari and Android are unchanged.

## [Unreleased] — 2026-12-20, schedule simplified

### Changed
- **No more session requests.** Members no longer request a session for supervisors to fulfil: they add their own climbing time (*+ Add My Climbing Time*), whether or not a supervisor covers it. Supervisors add supervised sessions as before. Requests already on the calendar now show as climbing time, without the purple, and their author can still edit or delete them. The *Fulfil this request* button and the "No supervisor on this session yet" note are gone.
- **Joining adds your own entry.** *Join this session* opens the usual form with the session's hours filled in, which you can change. You get your own climbing time, or your own session if you're a supervisor, and the session you joined is left as it was. Climbing time can be joined too.
- **Back-to-back entries merge.** When someone adds or moves an entry that overlaps or touches another of theirs of the same kind, the two become one: Brooke at 12–1, 1–3 and 3–4 becomes one 12–4 entry. A session and climbing time never merge with each other.

### Added
- **Duration instead of end time.** New entries are set by how long they run, starting at two hours. The app remembers the last duration each person used, on that device. An *End time* tab is still there, and is what editing and joining start on.

## [Unreleased] — 2026-12-20

### Added
- **Join at your own hours.** Joining a session now asks when you're coming, prefilled with the session's hours. At the same hours you go on its roster as before. At other hours the session is left alone and you get your own entry beside it. A supervisor gets a supervised session of their own. A member gets a *climber entry* for the time a supervisor covers, shown as a pink outline, and a request for any time nobody does.
- **Supervisors fulfil requests.** On a request, a supervisor's button is *Fulfil this request*, with the same choice of hours. At the request's hours it becomes their session, with the requester on it. At other hours the supervisor gets their session, the requester keeps the shared stretch as their own entry, and any part of the request outside the supervisor's hours stays a request. Joining a request as a supervisor used to leave it a request with a supervisor listed on it.
- **Editable titles.** Every new session and request shows its title, prefilled with the usual "Artur (super)" or "Garry (requested)", and it can be changed. Supervisors and admins can rename anything on the schedule. Members can rename and edit any entry they made, climber entries included. A title written by hand survives people joining and leaving.

### Changed
- **The Schedule tab's create buttons are at the bottom**, under the day, within thumb reach on a phone.
- **Every entry the app writes records its kind,** so renaming a session can't turn it into a special event. The Home banner, the month view's dots and request reconciliation all read the kind rather than the title. The banner names the supervisor from the roster.
- **Splitting a request keeps its owner and title.** When a new session cut a request in two, the second half was rebuilt from the title alone. Whoever made the request could then no longer edit it.

## [Unreleased] — 2026-12-19

### Security
- **Members' private details are private.** Email, phone, emergency contact, staff notes and signed waivers moved off `users/{uid}` — which every signed-in member can read, and always could — into a new `userPrivate/{uid}`, which only the member themselves and admins can. Supervisors keep names, passes and punches, and can still add a walk-in and record a waiver they witnessed; they can no longer read anyone's contact details. `DESIGN.md` has the full write-up.

  It had to be a second document, not a hidden column: Firestore rules grant a whole document or none of it, and `users/{uid}` has to stay readable to everyone because setup searches it for a record to claim.

- **The setup screen no longer hands out a member's contact details.** Typing a legal name and tapping *This is me* used to prefill that record's phone, contact email and emergency contact — so anyone who knew a member's full name could read them off the form. A claim by legal name now carries the membership and history and nothing private: the member enters their details fresh and signs the waivers again, and the old record's details stay where an admin can join them up. A claim by email — which the rules can verify — still carries everything. The masked email on the *Is this you?* card is gone too, replaced by when the member joined and last climbed.

- **Supervisors can no longer make themselves admins.** `firestore.rules` let a supervisor write any field of any member's record, so one could set `isAdmin` on their own — and an admin can read everyone's private details and grant roles to anybody. A supervisor may now change another member's record only the ways the desk does: sign them in, spend punches (their own or donated), and record a purchase, which always lands pending for an admin to confirm. Roles, names, confirming or cancelling a purchase, adding punches without flagging them, and deleting a member are admin-only. A walk-in a supervisor adds must start blank — no pass, punches or role. In admin-web, editing a member and confirming or denying a pass now say they need an admin.

- **`lastUpdatedBy` no longer publishes a member's own address.** It recorded the writer's email on the public document, so every member who had ever edited their own profile had theirs on show. Their own edits now record `self`.

### Changed
- **Supervisors see less of a member on the Members tab.** Preferred name, legal name, access pass, punches, and the sign-in and pass history behind them — and nothing else. The list no longer shows a member's email under their name (it shows their legal name when that differs), the search matches names only, and the Super tag is gone from their view. Nothing on the tab is editable by a supervisor; admins see and edit the whole record, unchanged.

  The search narrowing is part of the point: a search that still matched on email would let a supervisor find an address's owner by typing it. The private fields themselves are now out of a supervisor's reach in `firestore.rules` (see *Security* above); this is the screen matching them.
- **admin-web** reads and writes both halves. Signed in as a supervisor it shows names, passes and punches, leaves contact columns blank, and refuses to save over them; adding, deleting and the two CSV imports need an admin, since they work by email.
- The desk's member picker searches names, legal names included, and shows the legal name rather than the email.

- **`firestore.rules` deploys itself on merge.** `deploy-rules.yml` had failed on every run since it was added: the deploy service account carried Hosting permissions only. It now also holds Firebase Rules Admin, and the first manual run passed the emulator tests and released the rules. Rules and app ship from the same merge in no set order, so a rules change has to work with both app builds.

### Fixed
- Removing a sign-in book entry could fail when it should have reset the member's last visit: it cleared `lastSignInAt` by writing `undefined`, which the Firestore SDK rejects. Profile writes now turn `undefined` into a field delete.

### Deploy order
1. `firestore.rules` (by hand — `deploy-rules.yml` still lacks permission). Additive: older app builds keep working.
2. Merge — the app and admin-web deploy themselves.
3. `scripts/migrate-private-fields.mjs`: dry run, then `--confirm --keep-field`, then `--confirm`.

---

## [Unreleased] — 2026-09-11

### Changed
- **The boulder card's photo icon is twice the size**, and it now stands beside both the badges and the grade bar rather than above one of them. At 80px it is as tall as those two together, so stacking it would have left a column of empty space next to a thin bar. The grade bar gives up the width, which is the trade being made on purpose: the picture identifies a problem faster than the bar does.

  New icons are stored at 192px rather than 96 — a 40px icon was comfortably oversampled at 96, an 80px one is not, and a phone screen is two or three device pixels to each CSS one. Still under 10 kB. Icons cropped before this will look a touch soft until they are re-cropped.

- **Badges on the list are just the shapes now — no counts, no names.** Tap one and its name appears under the row. Five badges each carrying a nine-pixel label made a line of small print nobody reads at a glance, and the counts were the least of it: a badge reading `3` invites "three out of how many?", which the card cannot answer. The boulder overview still lists every badge with its count, which is where that detail belongs.

  Four badges on the card rather than five. An 80px icon and four discs fit the narrowest phone still in use with room to spare; the fifth pushed the leftmost disc under the icon. Nothing is only visible on the card — the overview has them all.

- **A named problem puts its wall and tape on a second line.** They used to run into the name on one line as `Long Reach  |  Cave Right  |  Red Tape`, which on a phone truncated somewhere in the middle of whichever part you were actually looking for. An *unnamed* problem still leads with the wall and tape, there being nothing else to give the line.

### Fixed
- **The boulder card is no longer a `<button>` containing buttons.** It always held three of them — Project, Like, Log — and a button inside a button is invalid HTML that browsers resolve however they see fit. Now a `div` with the keyboard handling written out, which is also what let the badges become tappable.

---

## [Unreleased] — 2026-09-09

### Changed
- **A boulder's star rating is now yours alone.** The community rating is gone — no average on the card, no vote count in the overview, no *Quality ratings* tile in the season summary, no *Avg Quality* column in `admin-web/`. In its place, **My Rating**: three stars in the boulder overview and on the log form, showing what *you* thought of the problem and nothing else.

  This is a privacy change, not a display change, and it had to move the data to be real. Ratings used to live in a `qualityVotes` map on the boulder document, which every signed-in member can read — hiding the average in the UI would have left everyone's vote sitting there for anyone who opened the network tab. They now live in `userBoulderData/{uid}`, a document `firestore.rules` lets nobody but its owner read or write. There is no aggregate to publish because the server cannot assemble one.

  The rating is also part of logging a climb now, which is where an opinion about a problem actually forms. Rate it on the log form and the value goes to both the log entry and your standing rating for that boulder; open the form again and it comes back pre-filled rather than blank.

- **Sends and attempts became one number: Climbed.** The boulder list showed `✓3 △7` and left you to add them up. It also made a hard problem — lots of attempts, few sends — look *less* travelled than an easy one, which is backwards for the question the card is being asked: is anyone on this? One count now, sends and attempts together. The overview modal still breaks it down; the list does not.

- **The top-right corner of a boulder card is one line.** Likes, Climbed, and your own Sent/Tried chip used to stack into a three-row column that pushed the title around. They sit on a single row now, and the badges below them are right-aligned to the same edge.

- **Every boulder card carries a round photo icon**, at the left of the grade bar, which gives up the width for it. Problems without one get a numbered placeholder so the column of icons stays straight.

  **You choose the circle.** The boulder form has a *List icon* field with its own picker — take a photo or pick one — which opens a cropper: drag the picture around, zoom, and the circle you see is exactly what gets saved. It is a separate picture from the boulder photo, and separately framed, because a wide shot of a problem centres on the wall and the automatic square out of the middle of one is almost never the hold or the move that would identify it in a list. When the photo *is* the right source, **Make icon from this** opens the same cropper seeded with it.

  The icon is deliberately tiny — 96px square, a couple of kB — and is the only image the card draws. See the iPhone notes below for why that matters more than it sounds.

### Added
- **A half day, for half the price — and half a punch to pay for it.**

  Two new ways to climb for part of a day. **Half Day Pass** is a $10 drop-in, sitting beside the $20 one in the access sheet and recorded the same way: a line in the sign-in book, nothing written to the profile. **Use Half Punch** is the other half of the same idea — the punch modal now asks whether this visit is a full day (1 punch) or a half (½), instead of assuming the whole thing. Supervisors get the same choice when spending a punch out of another member's account.

  The question is asked wherever a punch is spent, which now includes buying a pack on the way in. That used to sign you in on the spot for a full punch — deciding, without asking, that your first visit was a full day. The purchase credits the pack and the punch modal prices the visit, so the two are separate records and the answer comes from one place.

  So `punchPassRemaining` can now hold a half, and 4.5 is a real balance rather than a corrupt one. Everything that spends, gates on or prints a punch goes through `web/src/domain/punchPass.ts` — halves are exact in floating point, so a run of half-day visits lands on zero and not on 0.0000001, and a balance snaps to the nearest half when it arrives from outside the app. The admin panel's punch field steps by 0.5 to match, and its CSV import reads 4.5 instead of truncating it to 4 and handing the member a free half day.

- **A Popular sort on the Boulders tab**, beside Number, Name and Grade. It ranks by likes plus Climbed — an opinion and traffic, added unweighted, so a problem needs both to reach the top. Ties fall back to boulder number so equally quiet problems keep a stable order.

- **Small and Large versions of Jugs, Crimps, Slopers and Pinches.** A small crimp and a large crimp are not the same problem. The unsized originals stay on the list: every climb logged before today records a bare `Crimps`, and dropping it would orphan those badge counts. The variants reuse their base hold's colour and drawing, scaled up or down, so twelve badges did not become twelve new icons.

### Removed
- **The Hand-Jam, Finger-Jam and Foot-Jam badges**, from the app and from `admin-web/`.

### Fixed
- **The app was slower and flakier on iPhone than on Android.** Five separate causes, all fixed — `DESIGN.md` has the full write-up. The largest of them also needs `scripts/migrate-photos.mjs` run against the database before existing records stop paying for it.

  The headline: iOS Safari kills a tab at a much lower memory watermark than Android Chrome tolerates, so the page that merely felt heavy on a Pixel was being reloaded out from under people on an iPhone. That is what "buggy" was describing — a list going blank mid-scroll is the tab having died and come back.

  What it was doing to earn that. The Boulders tab **read every boulder the gym has ever set** on every visit — all seasons, removed problems included — because the season filter ran in JavaScript after the download; it is a server-side query now. Every card **painted a full-size photo**: ~200 kB on the wire, but roughly 6 MB as a decoded bitmap, times thirty cards on a scrolling list. And switching season **re-downloaded the entire KBC climb log** for rows it already had.

- **Photos are no longer stored inside the documents that list them.** This is the big one, and the rest of the iPhone work depends on it.

  A picture in this app is a base64 JPEG. Stored as a *field*, it is downloaded by every query that touches the collection — and the Boulders tab reads two collections whole: a season of problems, and every KBC climb ever logged. So opening the tab pulled down megabytes of pictures it never draws. A photo now lives in `<collection>/{id}/media/main`, a subdocument, and a query on the parent does not return subcollections. The screen that shows a picture fetches it; nothing else pays.

  `climbLogs` was the worse case: **nothing in the app has ever displayed a climb-log photo** except the edit form that wrote it, and every one of them was being shipped to the Boulders tab on load. They are also owner-only now — the log itself stays readable by every member so the community counts keep working, but the picture attached to it does not, which it always should have been.

  Nothing breaks in the meantime: the app reads both the old field and the new subdocument. `scripts/migrate-photos.mjs` moves what already exists — dry run by default, `--keep-field` to copy before committing, and safe to re-run.

- **Adding a photo from an iPhone failed silently.** The resize pipeline went through `createImageBitmap`, which Safari refuses for HEIC — the format the iPhone camera roll hands a file input by default. The same file decodes fine through an `<img>` element, so that is the fallback now. Genuinely iOS-only: Android's picker returns JPEG, where the original path always worked.

---

## [Unreleased] — 2026-08-25

### Added
- **Every cell in the boulder summary's grade × wall table opens up.** Tap one and it lists the boulders it is counting — number, name, and **the wall each is actually recorded on**. Tap a row's Total for every boulder of that grade, whatever wall it is on, which is the view that answers "I know there is a black boulder on the yellow wall, so why does that cell say zero": the boulder is in the list, against the wall its record names, and that is a record to correct rather than a count to distrust.

  A count you cannot look inside has to be taken on trust, and that cuts both ways — it is how a genuine miscount goes unnoticed, and how a correct count gets mistaken for a broken one. The list and the numbers beside it are built from the same function (`boulderCell`), with a test that walks every cell of a mixed season and asserts the two agree, because a cell reading 3 above a list of two boulders would be worse than no list at all.

  Boulders on no recorded wall show their **No wall** in amber in that list, so the ones needing attention are visible at a glance.

- **The app's Members tab has an Include inactive box, unticked by default.** It matches the directory in `admin-web/`, and it is there for the same reason: what the screen is *for* is the people currently climbing at KBC, and an imported roster can be mostly names nobody has seen in years. A member counts as active if they have been in within the last six months **or** hold a pass or punches — so somebody who bought a pass this morning is in the list before their first visit.

  **It says what it is hiding.** The count beside the box is measured against the search rather than against the whole directory, so it is about what you are actually looking at: search a name, find nothing, and the screen still reports how many matches it is holding back and how to see them. Without that, "No members found" reads as "not a member" — which, of a lapsed member standing at the desk, is the wrong answer.

- **Smart Sort — member lists now open on whoever you are most likely to be looking for.** Three screens ask the same question and answered it three different ways: the picker behind **Sign In Another Climber**, the **Members** tab in the app, and the member directory in `admin-web/`. Alphabetical is the order that takes no thought and helps least — the person standing at the desk is almost never near the top of the alphabet, so finding them meant typing their name every single time, in all three places.

  Two things say who they probably are, and the gym already records both: **when they were last in**, and **whether anything on their record admits them** — a confirmed pass, or a punch in hand. Recency decides first, access second.

  **Recency is compared as a bucket, not as an instant, and that is the whole design.** Taken literally, "last sign-in first, then the pass" would mean the pass never once broke a tie: a last sign-in is a millisecond timestamp, so no two members ever tie on it. So members are grouped by how recently they were in — this week, this month, this quarter, this half-year, longer ago, never — and within a group, where they are equally recent as far as anybody at a desk is concerned, the pass decides. The exact timestamp is still there one step below to order what is left, and the name below that so the order is *total*: without it, the hundreds of imported records that have never signed in and hold nothing all compare equal, and the list would quietly reshuffle itself on every keystroke.

  It applies to **search results too**, which is the point — the member you want is near the top before you have finished typing their name.

- **`admin-web/`: a Smart column, first in the members table.** It carries each member's place in Smart Sort order — `#1`, `#2`, `#17` — and its tooltip says why they rank there: *"Smart Sort #4 — Last in 3 days ago; annual pass in date."* The rank is worked out over the **whole** directory, so under a filter the numbers come out gappy on purpose: `#204` means the two-hundred-and-fourth likeliest member in the gym, not the fourth of whatever you are looking at. Clicking the header sorts by it, which is also what the table now opens on.

  It opened on **Last Changed** before, newest first, which answered "what has happened since I last looked" — a real question, and the wrong one to make everybody pay for: that is the question you have once a day, and finding a member is the one you have all day. Every column still sorts, Last Changed included, and it is one click away.

  The column is pinned to the left edge alongside the name, so the rank stays readable while you scroll out to the far right of a table this wide.

- **The Members tab in the app has a sort control.** **Smart** (the default), **Name**, and **Last in**. The other two are there because Smart Sort is a guess, however good — "who was in last" and plain alphabetical are both real questions, and a guessed order you cannot turn off is worse than no guess at all. **Last in** is deliberately the raw timestamp with no bucketing and no pass: answering "who was in last" with something that quietly reorders people by what they bought would be the wrong answer.

  The **Sign In Another Climber** picker has no such control and always uses Smart Sort. It is a sheet for picking one person out quickly, not a directory to read, and it has a search box for everything else.

### Fixed
- **The grade bar is analog again, and the average is truncated into the band it lands in.** The previous fix snapped a press to one of five steps, which is not what the bar is for: a setter who thinks a problem sits at the soft end of Black should be able to say so, and averaging a dozen such opinions is the point of collecting them. A vote is a position again — wherever on the bar you pressed — and the marker is drawn exactly there.

  What changes is how a set of votes becomes a colour. The grade is now **the band the average falls in**, not the nearest whole index. Several people voting low in Black average to something like 3.27, which is plainly inside the black band — the marker is drawn there — and rounding called it Pink. Truncating calls it Black, which is what the bar was showing all along.

  Rounding was wrong here for a reason worth stating: **the whole numbers are not the grades.** Index 4 is the far right *edge* of the bar, not the middle of Black, so "nearest whole number" asks which band **boundary** the average is closest to — a question nobody was trying to answer. The bar and the count now always agree, and there is a test asserting exactly that across a spread of vote sets: the grade reported is always the band the marker is drawn in.

- **`admin-web/`: the grade bar records where you pressed, not which band you hit.** It dragged smoothly and then stored `Math.floor(frac × 5)`, so every vote landed on its band's own edge — a Pink recorded as `3` sits at 75% of the bar, at the very top of Pink, and a Black recorded as `4` sits at 100%. Averaged with anything else, votes pinned to the edges drag the result upward: two Pinks and a Black came out Black. It stores the position now, the same as the app, so a vote means the same thing in both places.

- **A grade vote is the band you pressed. It was not, and boulders were counted a grade too low.** The grade bar is five equal colour bands, and the two clients disagreed about what pressing one means. `admin-web/` has always written the **band index** — `Math.floor(frac × 5)`, so pressing anywhere in Black is `4`. `web/` wrote a **position on the 0–4 scale** — `(x / width) × 4` — into the same `gradeVotes` map and the same `setterGradeVote` field. Pressing the middle of Black stored `3.6`; pressing just inside it stored `3.2`. Then every count rounded, and `Math.round(3.2)` is `3`.

  So a boulder that a setter and a member had both marked **Black** was counted, filtered, sorted and summarised as **Pink** — while the bar went on drawing its marker at `3.2 / 4` = 80% of the way along, which is inside the Black band. The screen said Black and every number said Pink, and both were reading the same field. It reached the Boulder Summary as a Black boulder on the Yellow Wall that the Black × Yellow cell insisted was not there.

  Three things change, and they are one change: **pressing** the bar now records the band, whole, exactly as the panel always has; the **marker** is drawn at the centre of its band rather than at `value / 4`, which is what made a Pink average look Black; and a **stored vote is read as the band it was pressed in** — `3.4` was a press at 85%, which is Black — so the history means what the people who cast it intended.

  That last one is safe to apply to every vote ever stored because whole numbers are fixed points: `snap(3)` is `3`. Nothing `admin-web/` wrote moves, nothing written from here on moves, and only the skewed positions are put back where they were aimed. Both clients now read votes the same way, so the bar, the boulder list's grade filter and sort, the climb log's established grade, the summary table and the panel's CSV export finally agree with each other.

- **The boulder summary no longer drops boulders out of the grade × wall table.** A boulder whose `locations` is empty — the add form asks for a wall and never insisted on one — or whose wall is spelled some way `LOCATIONS` does not list was counted in its grade row and in the **Boulders** tile, and then in no column at all. On screen that is a grade with boulders in it and not one cell to put them in, which reads as a count that has stopped working rather than as "nobody said where this one is", and there was nothing on the table to tell those two apart.

  Every boulder now lands in exactly one row **and at least one column**. Ones with no wall on record go under a **No wall** column, which only appears when something needs it, and the note under the table says how many there are, names any wall it did not recognise, and says to open the boulder and pick its wall. Wall names are also matched case- and padding-insensitively now, so a row stored as `yellow wall` counts under Yellow Wall instead of vanishing — the two clients both write the exact strings, but a document edited in the Firebase console or arriving from an older import need not.

  A boulder listing the same wall twice is also counted once on that wall rather than twice.

- **`admin-web/`: a member who bought a pass this morning is no longer listed as inactive.** The Activity column read one thing and one thing only — their last sign-in — so somebody who paid for an annual pass and had not been in yet looked, on the only evidence being consulted, exactly like a name on a roster nobody had touched in years. A pass or a punch in hand is the gym's other record of a live member, and it counts now: **Active** means they have been in within the last six months **or** they hold something that admits them. The **Include inactive members** filter follows the same rule, so unticking it no longer hides paid-up members who have not visited yet.

  A member with neither is still inactive — that is most of an imported roster until people start using the app, which is exactly what that filter is for. A sign-in dated in the *future* still does not count either: sorting has to put such a record somewhere and "recent" is the least wrong place, but a badge asserting somebody is active on the strength of a visit that has not happened is simply false.

- **`admin-web/`: a member ticked ADM in the directory can now actually sign in.** The gate read `users/{uid}` and nothing else — but a member added from this panel gets a document under a *generated* id (both **Add member** and the CSV import write with `users.add()`), and nothing exists at their Firebase uid until they sign in somewhere. So ticking **ADM** on somebody granted them nothing they could use: the panel that granted it met them with *Access Denied*, unless they happened to have opened the member app first and been linked there.

  Signing in now finds the record by email, wherever in the directory it sits, and **joins it to the Google account** — the same join the member app performs on first sign-in, down the same `linksOwnExistingProfile()` branch of `firestore.rules`. That the record actually *moves* is the point, not a detail: letting somebody past the gate on the email match alone would have been worse than the denial, because the rules ask exactly the question the gate asked — `isSupervisorOrAdmin()` reads `users/{request.auth.uid}` — so the panel would have loaded and then refused every write they made. The superseded copy is removed along with it, so nobody is listed twice, and the address the record was filed under is kept in `additionalEmails` rather than dropped.

  **It carries privileges across; it cannot mint them.** The rules re-check `isAdmin`/`isSupervisor` against the record named in `linkedFrom`, whose stored address must match the signed-in token's — and only a record *already* carrying a staff flag is joined at all, so a member who wanders onto the admin URL is turned away without their profile being touched. Onboarding is the member app's job. Matching by **legal name** stays the member app's business too, where the person picks their own record out of a masked list and the rules refuse to carry roles across it; an admin whose record holds an address they no longer use signs in there first, and the Access Denied screen now says so.

  **And a lookup that failed no longer reads as "you are not an admin".** The directory read sat inside a bare `catch {}`, so an outage or a rules change came back as a flat denial — a wrong answer rather than a failure, sending whoever hit it looking in entirely the wrong place. The screen now says what went wrong and offers **Try again**.

- **A session typed into Google Calendar by hand now reads as a session.** The app recognised its own roster format and only that — a `" + "`-separated segment ending in `(super)` — so while sessions are still being written straight into Google Calendar during the transition, "Artur super", "Super - Artur" and "supervised by Bea" all arrived as **special events**: blue on the calendar and in the schedule, not joinable, and not counted by the gym-open banner on Home, which is the part that actually misleads somebody deciding whether to come climb. The word now counts wherever it appears in the title, bracketed or not, in any capitalisation, and "sup", "supervised", "supervisor" and "supervising" count with it. Such an event is pink, labelled **Climb Session**, joinable, and opens the gym on Home; the roster reads the loose marker the same way, so the supervisor is "Artur" and not "Artur super", and joining one rewrites its title into the app's format.

  Two things it deliberately does not do. **Whole words only** — "Soup night", "Last supper", "Superb Owl party" and "Supermarket run" are not sessions. And **a negated marker does not count**: "No supervisor tonight", "Unsupervised open gym" and "Non-super event" stay special, because the one thing a loose match must not do is put "OPEN NOW" on the Home screen for a title saying the gym is unsupervised.

  What it costs: "super" as an adjective — "Ladies Night (super fun)" — now reads as a session, where the old anchored rule excluded it. That anchor is the same one that threw out every hand-typed session above, so it is a straight trade. An event created **in the app** carries `type: 'specialEvent'` and is unaffected however it is titled, which is the way to keep a "super"-titled event blue.

- **A member who is not a supervisor can see their own profile.** They could not, at all. The one card showing your own name, pass, punch count and contact details sat at the top of the **Members** screen — which is behind `RequireRole check={isPrivileged}` and hidden from the nav for everyone else — so the only people who could read their own record were the ones who could already read everybody's. An ordinary member had no way to check how many punches they had left, correct a phone number, or see when their pass runs out.

  It is its own screen now, at `/profile`, reached from the avatar in the header at every size — not a seventh tab, since the bottom bar is already six wide on a phone. It carries **My passes** (the pass and whether an admin has confirmed it, the dates with the days left on them, punches remaining, last visit, anything awaiting confirmation, and both histories — access passes and visits), **Personal information** with the same edit form supervisors use on a member (names, contact, emergency contact, notes for staff), and **Waivers** with what was signed and when. Nothing here writes a pass: `firestore.rules` has always let a member read and update their own `users/{uid}` as long as the write keeps off roles, passes, punches and confirmations, so this needed no rules change — the gap was that the app never offered the screen.

  The duplicate card is gone from **Members**, which is now the directory and nothing else.

- **`admin-web/`: the member directory is the page now, not a table inside a card inside a scrolling page.** Three scrollbars for two axes: the table's own pair, plus the page's, and the table's horizontal one could only be reached by scrolling the page down first — so the bar you needed in order to read the columns to the right was the one you could not see. There is one of each now, both belonging to the area under the nav bar. Scrolling down is the page scrolling: the heading, the buttons and the filters go with it and the table is left the whole window, with its header row stuck to the top. Scrolling sideways moves the table alone — the heading and filters are pinned to the left, because a search box that slides off the screen when you go looking at the right-hand columns is a search box you have to scroll back to reach. The horizontal bar sits on the bottom edge of the screen and stays there. The card is gone with all of it: a border and two insets around a table wider than the monitor bought nothing.

- **`admin-web/`: the PDF exports are gone, and so are the per-tab Drive buttons.** Every tab carried its own ⬇ PDF and green ☁ Drive pair, each one generating a document nobody was reading and filing it in its own corner of Drive; the Members tab's row held nothing else, so it went entirely. **Backup to Drive** in the header is the one button now, and it already wrote the same ground as CSV. The per-tab ⬇ CSV buttons stay. The waiver's *generated* PDF goes with the rest; the link to a **scanned** waiver on a member's record stays, since that is a document somebody uploaded rather than one this page prints. `html2pdf.js` is no longer loaded at all.

- **`admin-web/`: the pinned name column's header was not pinned.** Only the body cells carried `col-name`; the header cell did not, so it scrolled away with the rest of the header row and left the pinned names labelled by whichever column happened to be passing. It is sticky on both axes now and outranks the other header cells, which are sticky at the same depth and come after it in the DOM. The whole column — header included — is tinted light blue, so it reads as the edge of the table rather than as a row that failed to scroll.

- **`admin-web/`: the member directory opens on what changed last.** Newest first, rather than alphabetically: the question on landing there is what has happened since you last looked, and the alphabet is one click away. Records nobody has touched sort to the bottom.

- **`admin-web/`: the access pass end date follows the start date.** It already followed the *pass* — picking Annual filled in twelve months from the start — but moving the start date afterwards left the end date where it was, which is exactly what renewing somebody looks like. Both fields now recompute it, in the edit modal and in the add-member form, and the end date stays editable for the periods that are not simply the pass's length.

- **`admin-web/`: the purchases already recorded as `Active Member` can now be repaired, from their own notes.** Naming the pass on new purchases left every older row still answering "what did they buy?" with a membership state, and the Purchases tab is a history — the old rows are most of it. The pass was never actually lost: the notes line says what was bought (`Purchased: Annual Pass $450 ($38/m) — expires …`), so a **Fix N legacy access types** button reads it back and writes the real pass onto those rows. It appears only while there is something to repair, shows what it will change before changing it, and touches nothing but `accessType` — the notes are the evidence, and they also carry the price, which no pass label does. Rows whose notes name no pass are left alone and reported rather than guessed at, and each one is flagged in the table so it reads as needing attention.

  **And the Sign-In Book will not write another one.** Its **Access Type** dropdown still led with `Active Member`, which is where these rows came from and would have gone on producing them after every repair. The four dated passes replace it, spelled the way the member's own record spells them.

- **Everything on a claimed record now comes across, and the old copy goes.** Membership, punches, dates, waivers, `memberSince`, sign-in history — all of it, with the superseded record removed so nobody is listed twice. `claimsThisRecord` no longer refuses to remove a record carrying a staff flag, which was the whole of the duplication described below.

  **The two staff flags are the exception, and cannot be otherwise.** `firestore.rules` refuses a name-matched write that arrives holding `isAdmin` or `isSupervisor`, and the reason is worth stating plainly: a legal name is public knowledge around a gym, and anyone at all can sign in with a fresh Google account — so a name-matched role would mean a stranger who knows an admin's full legal name becomes an admin over every member's record. They are not discarded either. The claimed record's flags travel as `claimedRoles`, the directory shows a **Roles to review** badge against that member, and opening them pre-ticks the boxes so granting is one Save. Saving clears the flag either way, because declining is also an answer.

- **Claiming a staff record by name produced a duplicate every single time.** Not sometimes — always, and by construction. `firestore.rules` refuses a name-matched write that arrives carrying `isAdmin` or `isSupervisor`, so the copy has to drop them; it then refuses the *delete* of the original, which still has them. The record was joined to the member's account and the old one left standing beside it. Such a record is now shown on the confirm screen but not offered as claimable, saying why: sign in with the address already on it, which the rules can verify and which carries the roles across intact, or ask an admin to link it.

  **And the failed delete said nothing.** It was swallowed into a `console.warn` on the reasoning that the member holds their record either way — which is true, and they also end up listed twice with no sign anything went wrong. That is exactly how this went unnoticed. Removing the old copy is part of the join, not tidying afterwards, so a failure now says so; the join has already succeeded by that point, and saving again finds the profile in place and carries on.

- **The setup form asks who you are before anything else, and the answer is yours to give.** Finding a returning member by email finds the easy cases and misses the ones that matter — people change addresses, and the sheet has whichever one they used years ago. The form now opens on the legal name alone, which is the identity the gym files its records under, looks for every record carrying it, and shows what it found: *"We already have a member on file under that name. Is this you?"* with the address masked to `j•••@gmail.com`. Choose one and it is adopted whole, with everything on it; choose "None of these" and you are a new member.

  The version this replaces guessed, silently, and only when exactly one record carried the name — so two members sharing a legal name matched neither, which reads as "we have never heard of you" and quietly created a third. Who somebody is has an answer and the person signing in is the only one who knows it, so they are asked. The address is masked because whoever reads that screen has proved only that they can type a name.

- **A profile now has two addresses.** `email` is the Google account that signs in; `preferredEmail` is where KBC writes. Signing in with whichever account is on the phone in your hand while being reached somewhere else entirely is the ordinary case here — so adopting a record keeps the address it was filed under, and the setup form lets it be edited rather than silently replacing it with the Google one.

- **The waiver accepted names that were not the member's.** `memberName` fell back from the record's legal name through the Google display name to the email address to the literal string `Unknown`, which turned the one rule the screen enforces into "type whatever the profile happens to be called". It is the legal name on file now and nothing else; a record without one is refused outright rather than signed against a fallback.

- **The waiver could not be signed at all by some members.** The typed name was checked against the record's legal name with only the *typed* side trimmed and neither side folded, so a record carrying `Jane  Smith` or `José` could not be signed for however carefully it was typed. Both sides now fold the way the record matcher folds a name — case, accents, runs of whitespace. The Sign button was also `disabled` on a mismatch, which meant the entire feedback on getting it wrong was a button that did nothing: it is enabled as soon as there is a name to check, and the error says what was expected.

- **The setup form explained itself instead of getting out of the way.** Three sets of headings, a list of missing-field chips and a note about being signed in under the wrong address — the app narrating its own machinery to somebody who only wants to fill in a form. One heading now, and fields that arrive already filled, which says "we have you on file" without being told to.

- **`admin-web/`: a new member's Last Changed was empty.** `addMember` wrote `createdAt`/`createdBy` and no `amendedAt`, and the column reads the later of `amendedAt` and `lastUpdatedAt` — so a record made seconds ago read as one nobody had ever touched. Creating a record is a change to it.

- **`admin-web/`: purchases named a membership state where a pass belongs.** Every membership purchase recorded its access type as `Active Member`, which is not an access pass — so the Purchases tab answered "what did they buy?" with the same two words for a one-month pass and an annual one. Purchases now name the pass, in the same words the member's own record uses. Existing rows keep whatever they were imported with; opening one offers the real passes and keeps the old value as an option rather than silently repointing it. (Those existing rows are repairable in bulk now — see above.)

- **A member signing in under a new address had their membership replaced with a blank one.** This happened in production, to a real record, and everything below follows from it. The gym held the member under an address they no longer used; the email lookup found nobody; the app greeted a member of years' standing as brand new; and the form they were handed saved with `setDoc`, a whole-document write over the record it had just failed to find. The access pass went with it.

  **A record is now matched on email *or* legal name, and the name is tried twice** — once at sign-in against whatever Google reports as the account name, so the setup form opens already filled in, and again when that form is saved against the legal name the member typed, since the gym's records are kept under the legal name and Google frequently has a nickname. The narrow version this replaces would only match records nobody had ever used: no waiver, no sign-in, not confirmed by their owner. That sounds prudent and excluded exactly the records worth finding — real members, with a membership and years behind them.

  **A match is now lossless.** Signing in overwrites three fields on the record — email, display name, photo — plus whatever the member typed into the form. Pass, punches, dates, waivers, `memberSince` and sign-in history all carry across untouched, and the old address is kept in `additionalEmails` rather than dropped. The single path that writes a fresh document now checks first that the uid really is empty.

  **The trade this makes is deliberate and is the widest rule in the app.** A legal name is not a credential — it is public knowledge around a gym — so a member who knows another's full legal name can now reach their record. Two limits remain and are the only ones: a name matching two records matches neither rather than guessing, and roles never cross a name match (`firestore.rules` enforces that independently, so an imported supervisor must sign in with the address on their record or be re-granted). Given a choice between losing a member's membership and this, the app now takes this. See `DESIGN.md`.
- **An imported purchase carrying a note never appeared on the Purchases tab.** A purchase is a sign-in-book entry whose notes carry `Purchased:` — that marker is the only thing separating a purchase from an ordinary visit, and it is what the tab filters on. A **Notes** column in the import file *replaced* that line rather than extending it, so every row carrying one wrote successfully, counted correctly in the preview, and was then invisible to the only screen that looks for it. The file's note is appended to the marker now, and a row with an empty Notes cell gains no dangling separator.

  **Purchases imported before this fix stay hidden until the file is imported again.** That is safe, and is the repair: an imported purchase's document id is built from the member, the moment and the pass — never the note — so re-running the same file overwrites those records rather than doubling the takings.

- **Members: the two role flags and Last Changed moved to the front of the directory.** They sat at the far right of eighteen columns, which put the three things you scan a directory *for* — who supervises, who administers, whether anyone has touched the record lately — behind a horizontal scroll. They now follow the pinned name column directly, so that whole question is answered without scrolling at all. **Waiver Signed By** is gone as a column: it restated the legal name two columns to its left in every row that had one. It is still shown and still editable in the member's record, where a guardian signing on someone's behalf makes it worth reading.

- **An imported climber's first sign-in now finds them, checks with them, and leaves one record behind — not two.** A roster imported ahead of a season is a list of people who have never opened the app, and all three of these only ever bite on the first sign-in, which is exactly when nobody is watching.

  **A complete record was never shown to the person it describes.** Matching by email already worked, and a record missing an emergency contact already routed to the setup form — but a *complete* imported record sailed straight past it to the waiver. The member signed a liability release against an emergency contact somebody else had typed into a spreadsheet, which they had never seen and could not correct. That record now stops at the setup form once, prefilled, titled "Does this look right?", and `profileReviewedAt` records that they confirmed it. Members already using the app are untouched: a signed membership waiver can only have come from this form, so holding one counts as having been through it.

  **Two silent degradations, one behind the other, both ending at the new-member form.** `findOrLinkProfile` caught its own email-lookup failure and carried on with "no record found", so a broken lookup and an absent member were the same answer to the caller. It now raises, because null there does not mean "no record" — it means "did not find one", and a member the gym has held for years must not be handed the registration form on the strength of that. A genuinely new member loses nothing by retrying.

  And when the lookup legitimately finds nothing, the form now says so out loud: if KBC does hold your record, it is under a different address than the one you are signed in with — named in the header right above — and filling this in starts a second membership rather than finding the first.

  **A failed lookup was presented as "you are new here".** `ProfileContext` caught everything the load could throw into a `console.warn` and left the profile null — which is the same state as a member with no record, so the gate sent them to the setup form. Someone with years of membership was told the gym had never heard of them, and if they believed it and filled the form in, `setDoc` wrote over the record that had failed to load. A dropped connection or a denied write became a wiped membership. Failure is now its own answer: the gate shows what went wrong, for which account, with Try Again and Sign Out, and never the form. `registerOrClaimProfile` also checks that the uid really is empty before writing a whole profile over it, because believing it is not the same as checking.

  **The email match depended on how the address happened to be stored.** The lookup filters on `email` equal to the lowercased address, which only ever matches a record already saved lower case. `admin-web/` is careful about that on import and on manual add — a list loaded through the Firebase console or a one-off script is not, and one row saved as `Jane@Example.com` was invisible. `firestore.rules` has always compared these addresses with `.lower()` on both sides, so the rules were the only half of the join that was case-insensitive. A miss on the indexed query is no longer taken as an answer: it falls back to reading the collection and comparing properly, on a first sign-in only.

  **There was no way out of onboarding.** Sign Out lived only in `AppShell`'s header, which renders once the gate has already passed — so a member the gate held, or anyone signed in as the wrong Google account, was stuck on the form with no way to leave and nothing on screen saying whose account it was. The session persists deliberately, so reopening the app dropped them back on the same form without ever asking. The setup form and the member's own waiver now carry a header showing the signed-in address and a Sign Out button. A supervisor signing a waiver for somebody else still gets the Back button instead — they came from inside the app and want Home, not the door.

  **Signing in with a different Google address created a second, empty profile.** The email lookup is the only thing that joined a member to their account, so someone on the imported list under a personal address who signed in with a work one matched nothing and registered from scratch — beside the record holding the membership they had paid for. The legal name they type into the setup form now identifies them instead: the pre-registered record moves onto their account carrying its membership, punches, `memberSince` and history, the old address is kept in `additionalEmails`, and the superseded document is deleted.

    A name is not a credential, so that path is deliberately narrow and stays narrow in `firestore.rules` as well as in the client. It matches only a record nobody has ever used — no waiver signed, no sign-in, not confirmed by its owner — a name matching two such records matches neither rather than guessing between two people, and `isAdmin`/`isSupervisor` are never carried across, since a legal name is public knowledge around a gym and the alternative is handing supervisor rights to whoever types one. An imported supervisor signs in with the address on their record, where the rules can check it, or is re-granted by an admin.

  **The superseded record was left behind for every ordinary member.** `findOrLinkProfile` has always deleted the original after copying it, but `allow delete` on `users/{uid}` was supervisors and admins only, so for everybody else that step failed silently and the directory listed them twice — once as themselves, once as the row the import created. Deleting a member is the most destructive thing these rules permit, so the new branch grants nothing the link itself did not: the target must be the record named in the claimer's own write-once `linkedFrom`, and must either carry the email they are signed in with (the same proof the link already required) or clear the untouched-record bar above. 10 new emulator tests cover the ways it must *not* work.

- **Three silent caps, and a fourth that mattered more than the rest.** `admin-web/` read a first page of each collection and then presented it as the whole thing, which is a wrong answer rather than a slow one — nothing on screen said anything had been left out.

  **The member directory stopped at 2000.** Beyond that, members were missing from the table and from the PDF export, and — the part with teeth — invisible to the CSV import's duplicate check, which matches rows against the loaded list. Re-importing a roster of 2500 would have created a second record for each of the 500 it could not see. The directory now reads the collection whole.

  **The Purchases tab showed nothing after a backfill.** Two separate causes stacked. It queried a date range defaulting to the last thirty days, so imported historical sales — the entire reason to backfill — fell outside it; and it capped at 1000 entries *before* picking the purchases out of the sign-in book, so ordinary visits counted against the total and could crowd out the purchases inside the window. The From/To filter is gone (a history tab defaulting to one month was the wrong default, not a mistuned one) and every purchase on record is loaded.

  **The Drive backup captured 500 members.** This is the one where a silent cap does real damage: it wrote 500 members, 2000 log entries and 1000 boulders to a file named `KBC_Backup_<date>.json`, counted them in its own manifest, and said nothing about the rest. A co-op of 2500 members had a backup of a fifth of them and no way to tell. All three reads are uncapped now.

- **The member directory's horizontal scrollbar stays on screen.** The table was wide enough to scroll sideways but scrolled the *page* vertically, so the bar sat under the last row — on two thousand members you had to scroll to the very bottom to reach it, and then scroll back up to see what you had moved. The table now scrolls inside a box no taller than the viewport, which keeps the bar in view from anywhere in the list. The header row sticks to the top of that box, so the sort controls stay reachable and the columns stay identifiable a thousand rows down, and the pinned name column takes the higher stacking rank at the corner where the two overlap. The Purchases table scrolls the same way, since it now loads everything.

  Not changed: the Sign-In Book still reads a date range with a 1000-entry cap. That one is a genuine filter on a log that grows forever, rather than a page size standing in for one — but the cap inside the range is silent in the same way, and is worth revisiting.


### Added
- **"Connect with KBC" is back on the Home screen.** The Discord, Facebook and Instagram buttons from `mobile@1cdfada/app/(tabs)/home.tsx`, at the same brand colours and the same three destinations, plus the KBC email underneath. The email differs from mobile in what a tap does: mobile opened a `mailto:`, which on a desktop browser hands off to whatever mail client the machine has registered — often none at all — so it now copies the address to the clipboard instead, which is what you wanted anyway when e-transferring a membership. Falls back to the old select-and-`execCommand` path when `navigator.clipboard` is unavailable, as it is on a dev server reached over the LAN by IP.
- **`utils/datetime.ts`**: the one place that turns a date into text, with tests. Nine files had reimplemented these formats and they had drifted — two screens hand-rolled a 12-hour clock (`${h % 12 || 12}:${min} ${ampm}` → "9:05 PM") while the rest asked `Intl` for a 2-digit hour ("09:05 PM"), so the same session read differently on the Schedule and in the Calendar list. Everything now routes through here on the no-leading-zero form. Also folds together the three separate today/tomorrow/yesterday checks — two comparing `toDateString()`, one comparing midnight-normalised timestamps — into `relativeDayLabel()`, and absorbs `isSameDay`, which existed identically in `domain/calendarEvent.ts`.
- **`tint()` / `faintTint()` in `constants/theme.ts`**, replacing `KBC.orange + '22'` written inline in five places. That trailing byte is the alpha channel of an eight-digit hex colour; naming it keeps the intent legible and stops the next caller reaching for a slightly different `'20'`. Two new tokens as well: `KBC.live` (the brighter green of the timeline's current-time line, deliberately not the brand `green`) and `KBC.surface`.

### Added
- **`firestore.rules` is deployed now — `deploy-rules.yml`.** It never was. `firebase.json` names the file, but both hosting workflows use `action-hosting-deploy`, which ships Hosting and only Hosting, so every rules change in this repository's history merged green while production went on enforcing whatever was last pushed by hand. The file read as the source of truth and was not connected to anything, which is the worst shape for an access-control layer to be in — and it is why a member joining their record could not remove the old copy of it: the branch permitting that delete existed only here.

  Runs on `main` alone: a hosting preview channel is its own site, but there is one Firestore and one set of rules for the whole project, so deploying them from a pull request would change what production enforces on the strength of an unreviewed branch. The emulator tests run again in the workflow before the deploy, because rules that lock every member out are not something to find out about from the live app. **The service account may need the Firebase Rules Admin role** — the one `firebase init` creates carries Hosting permissions only.

- **`admin-web/`: the member directory reads like a directory.** It uses the whole window rather than a 1200px column, and the table ends where the window ends — the height was `100svh - 200px`, a guess at everything above it, so the horizontal scrollbar sat off the bottom of the screen whenever an import form was open. It is measured now.

  **A search box and four filters**: name or email, access pass (including "awaiting confirmation"), role, and whether the profile is complete. All of it filters the list already loaded, so nothing here can hide a member the page never fetched.

  **An Activity column, and "Include inactive members".** Activity is the gym's own record of a visit — a member is active if they have signed in within six months. A member who has never signed in has never been seen and counts as inactive, which is most of an imported roster until people start using the app; that is exactly what the checkbox is for.

  **Last Changed is a date**, read in local time, and who changed it moved to the cell's tooltip.

- **`admin-web/`: every date in the panel is `yyyy-mm-dd`**, and `yyyy-mm-dd hh:mm` where the time of day is part of the record — tables, CSV exports and PDF headers alike, since all three read the same two helpers. They now assemble the string from the local parts rather than handing it to `toLocaleString`: the locale route reaches the same order under en-CA but decides the rest for itself, putting a comma between date and time and a 12-hour clock with "p.m." on some runtimes and not others. A column read downwards wants one width and one shape. A date that will not parse prints as an em dash rather than `Invalid Date`.

- **`admin-web/`: a purchase opens from its row.** The same gesture the member directory uses. The three per-row buttons are gone: PDF and Drive were a filing cabinet nobody was opening, and Delete now sits inside the modal, one deliberate step past opening the record rather than beside every row. Date, member, access type and details are all editable. The receipt-PDF machinery went with the buttons rather than staying as a decoy.

- **`admin-web/` deploys itself now — `deploy-admin.yml`.** It never had any automation: `deploy-web.yml` is explicit that it only ever touches the `web` hosting target, so a change to the admin panel would merge, CI would go green, and `kbc-app-admin` would stay exactly as it was until somebody remembered to run `firebase deploy --only hosting:admin` by hand. A silent no-op rather than a visible failure, which is the worst shape for this to take. Its own workflow rather than a second job on `deploy-web.yml`: the two sites share only the Firebase project, and `admin-web/` is a static file with nothing to install and nothing to build. PRs get a preview channel, merges to `main` go live, both path-filtered to `admin-web/**` and the hosting config. The workflow also parses the panel's single inline `<script>` before deploying — the whole thing is one script block, so one syntax error takes the entire admin site down rather than breaking a feature, and there is no bundler or test run on that file to catch it on the way past.
- **`admin-web/`: import a member list from CSV.** Paste the sheet or pick a `.csv`, preview what will happen row by row, then import. Column order does not matter and headers are matched loosely (`Legal Name`, `legal_name`, `Full Name` and `name` all land in the same place), the delimiter is detected between comma, semicolon and tab, and quoted fields carrying commas or newlines parse properly rather than being split down the middle. Excel's byte-order mark is stripped from the first header, which would otherwise stop that one column being recognised.

  **Email is the one required column**, because it is the hinge the whole feature turns on: `findOrLinkProfile` looks a member up by email the first time they sign in with Google and moves the imported record onto their real account. Every imported address is written lower case for that reason — that lookup queries the stored value verbatim, so a record saved as `Jane@Example.com` would never be found and the member would silently end up with a second, empty profile. The preview separates rows that are ready, rows that are incomplete (imported anyway, and flagged), rows that duplicate an existing member or repeat within the file, and rows with no usable email; only the first two are written, in batches, so importing a few hundred members doesn't look like a hung page.

- **Incomplete member records are flagged, and the member is asked to finish them.** A spreadsheet usually has names and emails and no next of kin, so an import can leave real gaps. `admin-web/`'s directory now shows an **Incomplete** badge against any member missing a legal name or any part of their emergency contact, with a count in the stats strip. On the app side the same rule (`domain/memberProfile.ts`, shared wording, 10 tests) routes those members to the setup form the first time they sign in — prefilled with whatever the import supplied, listing exactly what is missing, and titled to make clear they are topping up rather than starting over.

- **The two summary screens are back: Boulder Summary and Climb Summary.** The last of the unported screens, and the last entry on `web/CLAUDE.md`'s feature-gap list. **Boulder Summary** (a button on the Boulders tab, per season) gives boulder/send/attempt/like totals, a grade × wall table shaded by how many boulders sit in each cell, quality-rating buckets, and setter contributions. **Climb Summary** (a button on the Log Book tab, filtered by location) gives sends, attempts, projects, sessions, climbs-per-session and climbs-per-month, plus one bar chart per grade scale in play — V4 and Font 6C are not the same column, so they never share an axis. All the counting lives in `domain/summaries.ts` behind 29 tests, taking its grade scales and wall names as parameters rather than importing them from `services/`, which would have dragged Firestore in behind them.

  Three deliberate departures from `mobile@1cdfada`, all colour: **sends and attempts are green against neutral grey, not green against orange** — the app's usual pairing measures ΔE 5.1 under deuteranopia, below the ΔE 6 floor, so a red-green colourblind climber could not have told a send from an attempt in a stacked bar, which is the one thing the chart exists to show (green against grey is 12.7). The grey is de-emphasis rather than a second identity, and every bar carries its total as a visible label, which is what permits a fill under the 3:1 mark floor. **Setter contributions use one hue for every bar** instead of a cycling 15-colour list: setters are nominal, so a per-setter hue would have spent the identity channel re-encoding what bar length already says, and past about eight, hues stop being tellable apart anyway — the tail folds into "Other". **The grade × wall table shades cells on a single hue**, light to dark, so the shading reads as "how many" rather than as six unrelated categories.

- **A supervisor can sign in another climber again**, from its own button. "Sign In to a Session" stays what it always was — one tap, signs *you* in, for everybody — and **Sign In Another Climber** sits below it in supervisor orange, visible only to supervisors and admins. Home now reads by audience rather than by kind: two blue buttons every member uses on every visit, and an orange pair underneath that is the supervisor's desk work. Picking a climber opens a searchable member list showing what each could sign in with (active member, pending, punches left, no access), so a lapsed membership is visible before you tap. The whole flow is target-aware from there: the punch-pass prompt, buying an access pass, and the log entry all apply to the climber being signed in rather than to whoever is holding the phone, and the viewer's own profile is only reloaded when the sign-in was actually theirs. Whether an entry lands pending still depends on who is *doing* the sign-in, so a supervisor signing a member in confirms it in the same step. Ported from `mobile@1cdfada/app/(tabs)/home.tsx`; punch donation between members is still the one piece of that screen not carried over.

- **Punch donation between members.** The last unported piece of the old Home screen. "Use Another Member's Punch" appears in the access sheet, opens a picker of members who actually have a punch left, and spends one from their account to sign the climber in — logged on both sides as `Punch Pass (from <name>)` with a note saying how many they have left. Supervisors and admins only, matching `mobile@1cdfada` and, more to the point, `firestore.rules`: a donation writes to two different people's profiles, and `users/{uid}` updates are allowed only for yourself or as a supervisor, so offering this to a member would be offering a write the rules reject.

- **`scripts/wipe-firestore.mjs`** — deletes Firestore collections so a clean re-import can replace them, for the field rename above, which has no migration path by design. It is a dry run by default: it prints what it found and deletes nothing until `--confirm`, and then still makes you type `DELETE kbc-app-3307b`. It refuses a service-account key belonging to any other project, and refuses a collection name it does not recognise rather than "succeeding" by deleting nothing. `--keep-email` preserves named member records, because admin access lives in `users/{uid}.isAdmin` and wiping that collection otherwise leaves only the hard-coded super-admin able to sign in — it warns when you have not passed one, and names the collections that would be left pointing at members who no longer exist. `boulders` carries a `comments` subcollection, which a document delete would strand, so deletion is recursive.

  Its own package: `firebase-admin` is a server SDK whose credentials bypass the security rules, and it has no business in `web/`'s dependency tree.

- **Import past purchases from CSV.** The Purchases tab takes a sheet of historical sales — access passes, day passes and punch passes — the same way the Members tab takes a roster, so the receipt history can predate the app. `Member Name`, `Date` and `Purchase` are required; `Email`, `Amount` and `Notes` are optional. `Purchase` accepts the same vocabulary as the member import, so one spelling of "Annual" works in both. Dates are read as ISO, `d/m/y` or `m/d/y` — day-first, being a Canadian gym, except where a value over twelve in the first slot settles it — and a date that cannot be read is reported against its row rather than guessed into existence.

  Two deliberate limits. **An imported purchase is a record, not a grant**: it writes a sign-in-book entry and does not hand anyone a pass or credit punches, because these are things that already happened and crediting them twice is how a backfill turns into free climbing. Set a member's current pass on the Members tab. **Re-importing the same file overwrites rather than doubles**: each row's document id is built from the member, the moment and the purchase, unlike the manual form's random suffix — right for a live entry, wrong for a backfill you may run twice. An email that matches a member links the entry to their record; one that doesn't still imports under the name on the row, and says so.

- **The CSV import can set the access pass itself, not just a status.** `Access Pass` and `Status` used to be aliases for the same column, so a sheet whose column said "Annual pass" was read as a membership status, failed the `active|pending|inactive` test and landed as **inactive** — the pass silently discarded. They are separate columns now. `Access Pass` accepts `Annual` (also `12 months`, `Student Annual`), `8-month`, `4-month`, `1-month`, `Punch Pass`, `Drop-In` and `None`, spelled with or without dashes or the word "pass". A dated pass runs from `Access Pass Start` — or `Member Since`, or today — and its end date is worked out from its length unless the file gives one, so a roster carrying nothing but a name and "Annual" imports as a complete membership. Punch passes default to ten and drop-ins to none, and neither sets a period or an active status, matching `domain/membership.ts`: punch access is per visit and was never a membership. A pass whose end date is already past imports as inactive rather than reviving itself, and an unrecognised value is reported against that row instead of being guessed at.
- **A pass can be picked by name when editing a member.** The editor offered a start date, an end date and a status and left the admin to do the month arithmetic — get it wrong by a week and the app names the pass differently from what was intended, because the name is derived from the gap between the dates. There is now an Access Pass dropdown that fills the end date in from the start; the dates remain what is stored, so this is a shortcut past the arithmetic rather than a new field to disagree with them.

### Fixed
- **The Edit button was scrolled off the right edge of the member directory.** Thirteen columns of member data are wider than the page, and Actions is the last of them, so Edit sat beyond the right edge behind a horizontal scrollbar that is easy to miss entirely — the button read as having been removed. It is pinned to the right edge now and stays put while the rest of the table scrolls under it.
- **A pass set in the admin panel was nameless in the member app.** The panel wrote the start of an access pass to `accessPassStart`; `web/` reads `membershipStart` and names the pass from the span between it and the expiry. Nothing read the field the panel was writing, so every membership granted here reached the member with no start date, and the app fell back to calling it "Access pass" with no dates on their profile. Both the Add Member form and the editor now write `membershipStart`; records already carrying the old field are still read from it, so nothing has to be migrated.
- **Opening a member and pressing Save could invent a pass they never had.** The editor filled its start-date field from `memberSince` when no pass start was stored, so opening an inactive member and saving any unrelated change — a corrected phone number — wrote them a pass beginning on the day they joined. The field now shows a pass start or nothing, and clearing the dates clears the stored pass rather than leaving an expired one behind an inactive member.
- **A pre-registered member added with a capital in their email never linked to their account.** `admin-web/`'s Add Member form trimmed the address but did not lower-case it, while `findProfileByEmail` queries for the signed-in address in lower case — so `Jane@Example.com` on the roster was never matched, and Jane got a second, empty profile on first sign-in while the record holding her membership sat orphaned. Both the manual form and the new import now write the address lower case.
- **Completing setup wiped what an imported member had already been given.** The setup form only ever ran for brand-new members, so it wrote a fresh document with `setDoc`. Now that a member can arrive from an import or from a supervisor with a membership, punch passes or a supervisor flag already on their record, and can be sent to that same form for the gaps in it, writing over the top would have reset `membershipStatus` to inactive, punches to zero, both role flags to false and `memberSince` to today — quietly cancelling what they had paid for. A profile that already exists is now updated in place with only the fields the member just supplied.
- **The sign-in book names the pass, never the status.** A membership sign-in was logged as "Active Member", which told a supervisor reading the book nothing about what the member actually holds — and asserted "active" of a purchase still waiting on admin confirmation. Entries now carry the pass itself (`Annual pass`, `4-months pass`, `Student annual pass`…), pending or not; the separate pending flag on the entry is what records the confirmation state. Buying a membership logs the option bought, which also stops the student rate being flattened into the same label as everything else. `passLabel()` was a second copy of `getPassId`'s month-bucketing differing only in capitalisation, and now delegates to `getPassLabel` so the book and the member directory cannot drift. `accessKind()` was widened to keep classifying these as memberships — it matched on the word "member", which the new labels do not contain.

### Changed
- **`membershipStatus` is gone, split into the two things it was pretending to be.** One field held `active | pending | inactive`, and was asked to answer both "which pass does this member have?" and "has an admin confirmed the payment?" — so it answered neither. The pass is now **`membershipAccessPass`** (`annual`, `8month`, `4month`, `1month`, `punch`, `dropin`, `none`) and the confirmation is **`membershipConfirmed`**, a boolean. The member import's column is named `Access Pass` to match the field it writes, and the directory, the member app, the sign-in book and the PDF export all name the pass rather than a state. `firestore.rules` moved with it: what used to be "a member may not set their status to active" is now "a member may not set `membershipConfirmed` to true", which is the rule that was always meant — recording your own purchase is the point of the purchase flow, approving it is not. The lapsed-membership branch likewise only permits a self-downgrade to `none`.

  The pass is **stored** now rather than inferred from the gap between `membershipStart` and `membershipExpiry`. Deriving it meant a 4-month pass an admin dated slightly wrong silently read back as a 1-month one, and the panel and the app each did their own bucketing. `passFromDates()` survives for the one case that still needs it — an import row carrying two dates and no pass column.

- **The Purchases tab sits next to the Sign-In Book.** Both are the front desk's record of a visit; Members and KBC Climbs are reference data you go to deliberately. It was last in the row, after the climbs.

- **The member directory named a status where it should have named the pass.** The Access Pass column printed `active`, `pending` or `inactive` — which is the confirmation state, not the pass. An admin looking up whether someone was on a monthly or an annual had to open their record. The column now names the pass the same way the member app does (`Annual pass`, `4-month pass`, …), marks a pending one as pending, says **Punch pass** for someone holding punches and nothing else, and admits **Pass (no dates set)** rather than implying a period nobody recorded. A Start Date column sits beside the end date, since the pass name is derived from the pair and an end date alone says nothing about which pass it belongs to. The PDF export follows.
- **Re-importing a member updates them instead of being skipped.** A row whose email already belonged to a member was refused as a duplicate, so the CSV was a one-shot: correcting a phone number or renewing fifty passes meant editing fifty records by hand. Those rows now merge onto the existing record. Only the columns the file actually carries are written — a blank cell leaves what is stored alone, so a two-column sheet cannot flatten everything it omits — and the write is a merge, so waivers, punch history, the linked Google account and everything else no spreadsheet carries survive untouched. The emergency contact is one JSON field, so a row supplying only the phone is merged into the stored name and relationship rather than replacing them. The preview names, per row, exactly which fields will change; a row that matches what is already stored is marked **No change** and not written at all, making a repeated import of the same file a genuine no-op rather than a second pass of identical writes. Matching is by email, the identifier the sheet, the panel and the member's Google account all already agree on.
- **A boulder's page shows where it is on the gym floor plan.** The `GymMap` was only drawn when adding, editing or filtering — the one time you already know where the climb is. Opening a boulder listed its walls as text chips and nothing else. The map now appears in the Location section too, in a new read-only mode: walls are still highlighted but nothing is pressable, unmarked walls fade back so the marked ones read at a glance, and the chips render as spans rather than disabled buttons so they stay out of the tab order and are not announced as controls. The text chips are kept underneath, since the map's labels sit at angles and a plain list is the unambiguous read.
- **Short messages appear in the middle of the screen, on a colour that says what happened.** The confirmation after a sign-in, the reason one was refused, the error when a write failed — all of it was a black bar tucked under the header, which on a phone landed above where you were looking and was easy to miss entirely. There is now a shared `Toast` component, centred, and its colour carries the outcome: green for done, KBC pink for a genuine failure, orange for the expected refusals ("already signed in today", "no punches remaining") that are answers rather than faults. Text colour is chosen per background rather than fixed at white, because KBC green and orange are light enough that white on them is 2.4:1 and 3.1:1 — both under WCAG AA at this size — while black clears 6.8:1 on either. The backdrop takes no pointer events so a message never blocks the button beneath it, only the message itself is tappable (to dismiss early), and it sits above modals so an error raised inside one is still visible.
- **Supervisors read member records; admins change them.** The membership panel, the pass/expiry/punch editor, the pending-purchase confirm and cancel actions, and "Edit Full Profile" are all admin-only now — a supervisor still opens a member and sees everything, with a line saying access passes and profiles are read-only and an admin can change them, rather than being left to wonder why the buttons went. Note this is a UI change only: `firestore.rules` still permits `isSupervisorOrAdmin()` to update `users/{uid}`, and it has to keep permitting something, because supervisors legitimately write to other members' documents when signing them in, donating a punch, cancelling a sign-in in the book, and signing a waiver for a member they just created.

- **The boulder edit and log screens opened behind the boulder you opened them from.** Tapping Edit on a boulder appeared to do nothing until you dismissed the overview, at which point the form was revealed underneath. Every modal renders at the same z-index, so the later one in the DOM paints on top — and the overview was written last, below the form and log modals it opens. The overview now renders first, so the two stack above it, and closing one returns you to the boulder rather than to the list.
- **Adding a new member confirms it before moving on.** `NewMemberModal` already had a success screen, but nothing ever showed it: it called `onCreated` in the same breath as setting the message, and Home's handler navigates straight to the liability waiver, so the modal unmounted in the same tick. (Its `setTimeout(onClose, 2000)` was then firing on an unmounted component.) It now holds the created member, shows "*name* was successfully added" with what happens next, and only continues to the waiver when you press the button.

### Changed
- **Signing out now actually lets you sign in as someone else.** `new GoogleAuthProvider()` sets no `prompt`, so a browser with exactly one Google account signed in skips the chooser and hands that account straight back — signing out and back in silently returned you to the account you were trying to leave, which is what made switching accounts on a shared device feel impossible. The provider now asks for `prompt: 'select_account'`, so Google's chooser appears on every sign-in. Reopening the app still keeps you signed in: that half was deliberately left alone after trying it the other way, because dropping the session on every close charged a daily sign-in to every member on their own phone to solve a problem that only bites when somebody deliberately signs out. Persistence is now stated explicitly at `initializeAuth` (IndexedDB, falling back to localStorage — the same pair `getAuth()` would have chosen) rather than left implicit, since a later `setPersistence()` call returns a promise and leaves a window where the SDK is still on its default.
- **`KBC.cyan` is now the logo's blue.** Every blue pixel in `KBC_logo.svg` sits on hue 196° at full saturation, with only brightness varying (it is a traced bitmap, so it shades). The token was `#00b4d8` — hue 190° and much lighter: close enough to look deliberate, far enough never to quite match the mark beside it. It is now `#007dab`, sampled from the logo itself. The darker value also settles a contrast problem rather than creating one: this token is used as text and border colour on white in a dozen places, where the old value was **2.46:1** and failed WCAG AA outright, and is now 4.64:1. White on it as a button background is the same 4.64:1, so the blue buttons on Home take white text, and the two cyan action buttons that had been forced to black text (Join this session, Confirm) are white now as well. This moves every blue in the app — special-event blocks and dots on the Schedule and Calendar, the selected-day pill, the Home tab's nav colour, the boulder and climb-log accents. `GRADE_COLORS` is untouched: it is a grade scale, not the brand.
- **Calendar: past events are in the list too, a month back.** The event list started at today, so a session that had already happened simply vanished from it — even though the month grid still showed a dot on the day. It now shows everything in the cache and opens scrolled to today, so recent sessions are a scroll up rather than gone ("who was supervising last Tuesday?"). The fetch window went from 14 days back to 30 to match. Past days are dimmed: with history and future in one list there is otherwise nothing marking where now is, and dimming costs no vertical space.
- **Calendar: the "Upcoming Events / Tap a day…" heading row is gone**, reclaiming the screen space it took at the top of the list.
- **Home: the social links open reliably from the installed app.** An installed PWA in standalone display mode ignores `target="_blank"` on iOS — the tap does nothing. Instagram and Discord got away with it because their apps claim those URLs as universal links, so the OS intercepts before the browser has to care; Facebook does not reliably claim `/vanity` Page URLs, which is why that was the one that looked broken. The links now try `window.open` first, which does escape a standalone PWA, and fall back to the anchor's own behaviour if it is blocked. The Facebook URL also gained its canonical trailing slash, removing a redirect hop — another place the hand-off to the Facebook app can fall over.
- **Calendar: the page scrolls as well as the list.** The tab was pinned to the viewport with only Upcoming Events scrolling inside it, so the month grid was always on screen taking roughly half the display. The page is now taller than the viewport, so scrolling it slides the grid up and away and hands the display over to the list, which scrolls on by itself from there. The list is sized to just *under* one screen, leaving a strip of calendar that never scrolls off: how much calendar survives at the bottom of the page is exactly viewport minus list height, so sizing the list to a full screen left none of it — every touch then landed on the list, and the page would only move again once the list had been scrolled back through every event to its own top. The strip is always there to drag the page back down. Heights come from `svh`, the *small* viewport height, so mobile browser chrome expanding cannot push the bottom of the list out of reach.
- **Members: the "Manage Admins" button is gone.** Granting and revoking admin is handled in `admin-web/` from now on.
- **Home: the three actions are one stack.** They shared no size, weight or spacing before — a large pink button, then two outlined ones at a different font size, spread on the page's 24px rhythm. They now share a single `HomeAction` component and sit 8px apart. **Sign In to a Session** and **Sign-In Book** are the pair a member uses every visit, so they are adjacent and both in KBC cyan; **Add New Member** is a supervisor tool and keeps orange below them. The cyan buttons take black text rather than white: white on `#00b4d8` is about 2.5:1, under WCAG AA even for large text, while black clears 8:1 — and the join and confirm buttons elsewhere in the app already pair cyan with black.
- **Every screen past the login page is loaded on demand.** The app built as a single 975 kB chunk, so a member opening Home also downloaded the boulder editor, the waiver text, the admin screens and the sign-in book. Route-level `lazy()` brings the entry chunk to 795 kB (240 kB gzipped) with each tab arriving as you reach it; the remainder is mostly the Firebase SDK, which the auth and profile contexts need before anything renders. `LoginPage` stays eager — it is the one screen a signed-out visitor is guaranteed to see, and a spinner in front of the sign-in button costs more than the few kB it saves.
- **`// Ported from mobile/...` comments now carry the commit that still has the file.** 50 citations across 44 files became `mobile@1cdfada/...`, which reads as the command that opens them: `mobile@1cdfada/components/timeline-view.tsx` is `git show 1cdfada:mobile/components/timeline-view.tsx`. A bare `mobile/` with no path after it still means the old app in general, and was left alone. `web/CLAUDE.md` documents the convention.
- **Colours that duplicated the KBC palette now reference it** — `'#4db847'`, `'#f97316'`, `'#00b4d8'` and `'#9b5de5'` written as literals in `BoulderCard`, `ClimbRow`, `BadgeIcon` and `GradeBar`. Deliberately *not* touched: `GRADE_COLORS`, the badge colour table and the `GymMap` wall colours. Those are domain data that happens to overlap the brand palette, and folding them into it would couple a grade scale to a marketing decision.

### Changed
- **`admin-web/`: the member directory is the member record.** There is no Edit button and no Actions column: every field the edit modal used to keep out of sight is a column — preferred name, phone, the emergency contact split into name, relationship and phone, the waiver signature and who gave it, last sign-in, whether the profile is complete, and when the record last changed. Nineteen columns is far wider than the page, so the table grows sideways and scrolls rather than wrapping: nothing breaks across lines, every row stays one line tall, and **the name column is pinned to the left edge** so you can still tell whose row you are reading out at the far right. The pinned column used to be Actions, on the right, for exactly the opposite reason — the Edit button kept scrolling off the edge and reading as missing. Clicking anywhere on a row still opens the editor, which is where changing something belongs; a table this wide is for reading.

  **Every column sorts, the role flags included.** SUP and ADM were plain headers before, so "who are the supervisors" was a question you answered by scanning nineteen rows of badges. They sort as flags rather than as the word the cell renders, so the ones that are set group together. The new **Last Changed** column takes the later of `amendedAt` (written by this panel) and `lastUpdatedAt` (written by the app), and names whoever made that change — the record has two writers and neither field alone answers "has anyone touched this lately?".

- **A pending pass is confirmed or denied from the table.** Confirming a payment is the commonest thing anyone does on this screen and it used to mean opening the member, finding a dropdown, changing it and saving. A pass still waiting on confirmation now carries **✓** and **✕** beside it in the Access Pass column. ✓ confirms it and clears the pending record; ✕ asks first, then removes the pass along with the period it claimed — the same destination as the member app's own cancel action, so a denial reads identically wherever it was made.

- **"Payment Confirmed" only appears when there is a payment to confirm.** A member holding no pass was still asked the question, and it sat there answering "Yes" about nothing. The field is hidden — in the editor and in the Add Member form — whenever the pass is *No pass*, and saving in that state stores `membershipConfirmed: true` so nobody can read as pending against a pass they do not hold.

### Removed
- **Uploading a scanned waiver PDF.** The panel had a file picker that put a scan in Firebase Storage and hung a `waiverPdfUrl` on the member. The signature date was the only thing anyone ever read back off one, so it is **recorded directly** now: the Waiver section of the editor is a date-and-time field and a "signed by" name, and the member directory has a Waiver Signed column. A waiver signed on paper and one signed in the app land in the same record and read the same, rather than the panel keeping a second, parallel notion of what a waiver is. Anything else the record already carried — a guardian's name, the Google Docs link the app writes — is preserved on save and shown alongside; scans uploaded before this change are still linked from the editor and still counted in the stats strip, so nothing that exists becomes invisible. Emptying the date clears the waiver, and the app then asks the member to sign, which is the honest state for a waiver nobody can point at.

  Firebase Storage went with it. The waiver upload was the only thing the panel ever wrote a file for, so `firebase-storage-compat.js` is no longer loaded.

### Security
- **A member could give themselves a confirmed membership.** `canSelfUpdateAccess` asked whether a write *changed* `membershipConfirmed`, and denied it if the new value was true. But that field rests at **true** for everyone holding no pass — it is how "there is nothing awaiting confirmation" is stored, for every new member and for every pass an admin denies — so a member who wrote nothing but `membershipAccessPass: 'annual'` never touched the field the rule was watching. The diff came back clean, the write was allowed, and the record read back as a confirmed annual membership nobody had paid for. Extending your own expiry or backdating your own start worked the same way.

  The rule now also asks what the write **leaves behind**: a member's own write may not end with a confirmed dated pass if it touched the pass or either of its dates. Punch passes are deliberately outside that test — a punch admits a single visit and is held to account by `pendingPunches` and by the count itself, so the self-purchase flow legitimately moves someone onto `punch` without ever writing `membershipConfirmed`. Buying a membership, buying punches, spending a punch, clearing a lapsed pass and signing in are all unaffected, each with a test.

  Two `rules-tests` were already pointed at this and failing. One of them, **"a member cannot confirm their own purchase"**, was failing for its own separate reason: the fixture rests at `membershipConfirmed: true`, so the test wrote true over true — an empty diff, which no rule can deny, and which was never the scenario the name describes. It now seeds the pending purchase it is meant to be confirming.



---

## [Unreleased] — 2026-08-24

### Added
- **Climb sessions and special events are now distinct things.** `domain/calendarEvent.ts` gained `eventKind()`, returning `session`, `request` or `special`. A climb session is recognised by its title format — the roster `buildTitle()` writes, so any ` + `-separated segment ending in `(super)`, which covers both `"Artur (super)"` and multi-supervisor `"Artur (super) + Bea (super)"`. Anything else on the calendar, including events added straight in Google Calendar, is a special event. Only sessions and requests offer Join/Leave; a special event opens to a details-only view saying so. `extendedProperties.private.type` wins over the title when the app wrote it, so classification does not depend on a title nobody has edited yet.
- **Tap an empty stretch of the Schedule timeline to create something there**, as in any desktop calendar. The tapped time is snapped to the quarter hour and seeded into the form. Supervisors and admins get a climbing session, everyone else a session request — the same split the buttons above the timeline already made, now derived from one `defaultCreateKind()` so the two paths cannot disagree. A press that travels more than 8px is treated as a swipe rather than a tap, since swiping to change day still ends in a `click` (nothing scrolls horizontally to suppress it) and would otherwise pop the create form on every day change.
- **Calendar tab: Upcoming Events rows open the event**, using the same detail modal the Schedule uses, so joining or editing no longer means switching tabs to find the same event on a timeline.
- **Calendar tab: the month grid drives the list.** Tapping a day rolls Upcoming Events to that day — or to the next day that has anything on — and tapping the same day again opens it on the Schedule tab, which is already showing it because the first tap set the shared `selectedDate`. The list scrolls independently of the grid above it, so rolling to a day never pushes the month off screen.
- **`domain/calendarPermissions.ts`**: one place answering who may join, edit or delete a given event, with tests. Everyone signed in views everything and joins any climb session; supervisors and admins (every admin counts as a supervisor) create sessions and special events and change anything; everyone else creates and deletes their own session request and nothing more. Ownership reads `createdByUserId`, falling back to the title for the pre-`extendedProperties` events still on the KBC calendar, whose reconstructed participants carry synthetic `legacy_` uids that can never match. This is UX only, exactly like the other client-side role checks — see the standing `DESIGN.md` question about moving calendar writes behind the Worker.

### Fixed
- **Overlapping events on the Schedule were drawn on top of each other.** `layoutEvents()` compared each event against only the *last* event added to a group, so the common shape here — a three-hour supervisor slot with several short requests inside it — stopped registering as overlapping after the first, and every later event was drawn full-width over the session. It now builds clusters of transitively-overlapping events, packs each into the leftmost column free at its start time, then widens it rightward across columns nothing else needs while it is on screen, so an event only pays for the narrowness its neighbours actually cause. Side-by-side blocks get a pixel gutter, narrow blocks sit above wide ones so a short request inside a long session is never covered, and an event running past midnight is clamped to the end of the timeline instead of being drawn with a negative height.
- **A deleted session came back on the next refresh.** The `DELETE` itself was always correct; what followed was not. Google's `events.list` is eventually consistent and keeps returning a just-deleted event for a few seconds, so the reload fired straight after a delete put it back on the schedule and "Delete Session" looked like it had done nothing. `ScheduleContext` now tombstones the deleted id and filters it out of every consumer, retiring the tombstone once a later reload confirms Google has stopped listing it — so the set is self-cleaning and cannot grow unbounded.
- **Editing a special event rewrote it as a climbing session's shape.** The edit form only ever had the session path: it sent `start`/`end` as timestamps, so an all-day event silently collapsed onto midnight, and it offered no way to change the event's name. The form now takes its shape from what is being edited rather than from how it was opened — name and all-day switch for a special event, neither for a session — and `updateEvent()` clears the opposite time field explicitly so switching an event between all-day and timed cannot leave Google holding both `date` and `dateTime`. All-day events also now ask for the *last day inclusive* and convert to Google's exclusive end date on write, so a single-day event no longer has to be entered as a two-day one.
- **The gym-open banner counted special events as staffed sessions.** `getGymStatusFromEvents()` accepted any event whose `createdByRole` was supervisor or admin, which is set on every special event a supervisor creates — so putting a competition or a closure on the calendar reported the gym as open, with the event's name shown as the supervisor on duty. It now counts only real climb sessions.
- **The hardcoded super-admin was refused calendar writes.** The Schedule built its calendar identity from `profile.isAdmin` raw rather than through `domain/roles.ts`, so the `VITE_SUPER_ADMIN_EMAIL` account — an admin by email, without `isAdmin: true` on its profile — was offered the "+ Climb Session" button and then rejected by the service's own guard. Both calendar pages now derive that identity once, resolved, in `hooks/useCalendarUser.ts`.
- **`(requested)` was treated as part of a member's name.** `reconstructParticipantsFromTitle()` stripped a trailing `(super)`/`(sup)` but not `(requested)`, so a request with no tracked roster listed "Garry (requested)" as the person coming.
- **Calendar-tab jump-to-day landed behind the sticky heading**, which sits at the top of the list's scroll region and covered the day heading it had just scrolled to.

### Changed
- **Home: the "Add New Member" and "Sign-In Book" buttons are filled rather than outlined**, with centred labels, so all three actions on that screen read as one stack instead of one solid button above two outlines. The pending-sign-in count on Sign-In Book became a count-only badge positioned absolutely — "N pending" was wide enough to collide with the centred label on a narrow phone, and the alignment is the point.
- **The Schedule legend says "Climb Session" and "Special Event"** rather than "Supervisor" and "Events", matching the vocabulary the rest of the tab now uses.

---

## [Unreleased] — 2026-08-23

### Added
- **CI coverage for `worker/` and `firestore.rules`**: two new jobs in `ci.yml`, neither of which had any before. `worker-test` runs the Worker's typecheck plus its 24 token-verification tests — the JWT forgeries a verifier must reject (`alg: none`, HS256 confusion against the public modulus, post-signing tampering, cross-project `aud`/`iss`, expiry and clock skew), that opaque Google access tokens are refused, and that Google's live published signing keys still import under WebCrypto. `rules-test` runs 18 security-rules tests against the Firestore emulator.
- **`rules-tests/`**: a separate package for the security-rules tests rather than more cases inside `web/`'s vitest run. The Firestore emulator is a JVM application, so folding these into `web/` would turn `npm test` red for any contributor without a JDK, on a repo where nothing else needs one. `firebase-tools` is a devDependency there so `npm run test:emulated` works without a global install.
- **`web/scripts/generate-icons.py`**: regenerates the whole icon set from `KBC_logo.svg`, so the icons are reproducible rather than hand-made once. Handles two quirks of that file without modifying it — it is a traced bitmap carrying stray 1px slivers on its left and right edges, and its artwork sits off-centre in the frame, so the script trims, crops to the true content box and re-centres. Rasterising is done by headless Chrome because neither Pillow nor cairosvg can read SVG without native cairo.
- **`worker/scripts/get-admin-token.js`**: mints the Worker's Google refresh token. Ported from the deleted `mobile/scripts/get-admin-token.js` (`1cdfada`), but asks for a read-only scope and prints the token for `wrangler secret put` instead of writing it into a `.env`.

### Fixed
- **Every app icon was a scaffold placeholder.** The favicon, all PWA icons and the Apple touch icon shipped the generic blue Expo/Vite chevron, design guide-lines and all — only `kbc-logo.png` was the real mark, and nothing pointed at it. All are now generated from the vector logo. `favicon.ico` is multi-resolution (16/32/48/64) instead of a lone 64px, the maskable icon holds its artwork inside the 80% safe zone (verified against simulated circle and squircle crops), and `kbc-logo.png` itself is regenerated at 512px from vector rather than the previous 225px bitmap.
- **A blank white page for up to an hour after every deploy.** Firebase Hosting's default `Cache-Control: max-age=3600` applied to `index.html`, and nothing overrode it. A browser holding an hour-old shell requests the previous build's content-hashed asset, that file no longer exists in the new release, and the catch-all `**` rewrite answers with `index.html` as `text/html` — which a `<script type="module">` cannot parse, so the page renders empty with no visible error. Installed PWAs were insulated by their precache; this hit browser-tab users and fresh visitors. `firebase.json` now sets `no-cache` on the app shell and service worker (still cached, just revalidated first — a cheap 304) and marks `/assets/**` `immutable` for a year, since those URLs' bytes never change.
- **Pre-registered admins and supervisors could not sign in.** When an admin added someone to the roster and marked them supervisor, that person's first Google sign-in failed: `findOrLinkProfile()` copies their pre-registration profile to the real Firebase UID carrying `isAdmin`/`isSupervisor`, and both `create` branches rejected it — the self-create branch forbids either flag, and `isSupervisorOrAdmin()` reads `users/{auth.uid}`, the very document being created. The resulting `PERMISSION_DENIED` was not caught (that `setDoc` had no `try`/`catch`), so it threw into `ProfileContext.loadProfile`, whose `catch` only warns; `profile` stayed `null` and `OnboardingGate` redirected to `/setup`. The new supervisor landed on the brand-new-member form, and completing it minted a second profile with `isAdmin: false` while the original was orphaned. The client now writes `linkedFrom: <oldUid>` and the rules re-read that profile to confirm it exists, carries the same email, and already held the flags being claimed — so the branch can carry privileges across but never mint them. Ordinary pre-registered members were unaffected.

### Changed
- **CI runs on Node 24 throughout, on current action majors.** `actions/checkout` v4 → v7, `actions/setup-node` v4 → v7, `actions/setup-java` v4 → v5, `actions/cache` v4 → v6; every job's `node-version` 20 → 24. The action bumps clear GitHub's deprecation of the Node 20 *action runtime* (distinct from the Node the project builds on); the `node-version` move is because Node 20 is past end of life. Uniform versions also remove a real bug class — the rules tests' first run failed only because that job sat on Node 20 while they were written on 24, so a glob pattern that worked locally was silently unsupported on the runner. `worker-test` keeps a documented floor: its tests import a `.ts` file and rely on Node's type stripping, on by default only from 22.18.
- **`CLAUDE.md`**: records `rules-tests/` and the four CI jobs, and corrects the `worker/` entry, which still advertised the Google OAuth access token path removed below.

### Security
- **Worker no longer trades anyone's Google token for a KBC calendar token.** `verifyGoogleAccessToken()` validated a Google OAuth access token by asking Google's `tokeninfo` endpoint whether it was live and returning `res.ok`. But `tokeninfo` is a public introspection endpoint: it answers for *any* valid access token issued to *any* OAuth client, which is why its response carries an `aud` field — and that field was never checked. Anyone could register their own OAuth app, mint a token for their own account, present it, and receive a KBC admin calendar token. A textbook confused deputy. Checking `aud` would have closed it, but the only caller of that path was `mobile/` — never shipped, since deleted — so the path was removed outright. Opaque tokens now fail closed. Verification moved to `worker/src/verifyIdToken.ts` with an injectable JWKS source so it can be tested against a synthetic signing key.
- **The admin calendar token is now read-only.** It had been minted with `calendar.events`, which permits creating, editing and deleting events, while `web/` only ever calls `listUpcomingEvents()`. Rotated to `calendar.readonly`, so even a legitimately authenticated caller can only read. This required a new OAuth client: Google reveals a client secret only at creation and Cloudflare Worker secrets are write-only, so the original secret was unrecoverable — a rotation means moving `GOOGLE_ADMIN_CLIENT_ID`, `GOOGLE_ADMIN_CLIENT_SECRET` and `GOOGLE_ADMIN_REFRESH_TOKEN` together.
- **OAuth credential surface cut from six clients to two.** The Android and iOS Firebase apps left behind by the deleted Expo client were removed, taking their auto-generated OAuth clients and API keys with them, along with the retired `calendar.events` desktop client. What remains is the Worker's read-only client and the web client Firebase Auth uses for Google Sign-In.

---

## [Unreleased] — 2026-08-21

### Added
- **Web app migration**: new Vite + React + TypeScript PWA in `web/`, alongside the existing Expo app (moved to `mobile/`, frozen at feature parity). Same Firebase project, Firestore data model, and role hierarchy. See [WEB-MIGRATION-PLAN.md](./WEB-MIGRATION-PLAN.md) for the full plan and [web/CLAUDE.md](./web/CLAUDE.md) for current per-tab status. All six tabs now have real content:
  - **Home**: session sign-in (daily-limit enforced, active/pending membership, punch-pass use-or-buy choice), purchase-access (UI only — writes `pending` status for admin confirmation, matching mobile, no real payment processing), add-new-member-via-supervisor, gym-open/closed banner derived from the calendar.
  - **App entrance**: new-member setup form and membership/liability waiver signing (legal text ported verbatim), including a supervisor signing a waiver on behalf of a member they just created.
  - **Schedule / Calendar**: read-only day timeline and month view of the shared KBC calendar, reading through the admin-mediated Cloud Function rather than a per-user Calendar OAuth token (a deliberate divergence from mobile — see `web/src/services/calendar.ts`).
  - **Members**: searchable directory, admin/supervisor-editable membership panel (pass tier, dates, punch count, supervisor toggle, pending-purchase confirm/cancel), and Admin Management (grant/revoke admin) — now reachable from a button mobile itself never wired up.
  - **Boulders** (KBC mode): season selection, the community boulder list with filter/sort, grade + quality voting, likes, project marking, comments, logging an ascent/attempt, and admin add/edit/remove/moderate. Boulders' Personal mode (a separate self-contained data model for non-KBC problems/locations) is not yet ported.
  - **Log Book**: personal climb log, date-grouped, with logging/editing a climb at KBC or a custom location (including creating the location), delete, and filtering/sorting.
  - Plus: PWA install support (manifest, service worker, iOS/Android install prompts) and a Firestore data-integrity fix (see Fixed, below).
- **Firebase Hosting: second site for web/**: `firebase.json`/`.firebaserc` define an `admin` hosting target (existing `admin-web/` site, unchanged) and a `web` hosting target pointed at the Firebase project's previously-unused default site (`kbc-app-3307b`, already an authorized Auth domain). A `deploy-web.yml` GitHub Actions workflow builds and deploys `web/` to a PR preview channel or live on merge to `main`, using a `FIREBASE_SERVICE_ACCOUNT_KBC_APP_3307B` repo secret (now configured) — the deploy step skips cleanly with a warning rather than failing the check if that secret is ever missing.

### Fixed
- **Orphaned member profile docs (web/)**: linking a manually-created member's profile (synthetic `manual_<timestamp>_<random>` doc ID) to their real Firebase UID on first Google sign-in now deletes the superseded doc instead of leaving a permanent duplicate behind.

### Changed
- **Repo layout**: the Expo app moved from the repo root into `mobile/` (pure relocation, no code changes) to make room for `web/`.
- **The web app is now *the* app.** The Expo build in `mobile/` was never released and has no users, so it's no longer framed as a co-equal client "frozen at parity" — it's a porting reference kept only until `web/` closes its last feature gaps, then deleted. Docs updated throughout (`README.md`, `CLAUDE.md`, `mobile/CLAUDE.md`, `web/CLAUDE.md`, `DESIGN.md`, `WEB-MIGRATION-PLAN.md`) to reflect that, including removing the now-moot "keep mobile as a fallback" reasoning.
- **Calendar mediation — corrected record**: docs claimed Google Calendar access was mediated by `functions/getAdminCalendarToken`. It never was — that Cloud Function was never deployed (the Cloud Functions API isn't enabled on the project) while the Cloudflare Worker in `worker/` served the endpoint all along. The misleadingly-named `*_CLOUD_FUNCTIONS_BASE_URL` env var is what obscured this.

### Removed
- **`mobile/`**: the entire Expo/React Native app, deleted. It was never released — no App Store, no Play Store, no lasting tester distribution, no users — and `web/` now covers everything that mattered. Recoverable in full from git history at **`1cdfada`** (`git show 1cdfada:mobile/<path>`); the `// Ported from mobile/...` provenance comments throughout `web/src` still point at real, readable files there. Its CI job (`mobile-lint-and-test`) went with it.
- **`functions/`**: deleted. Never deployed, unreferenced by `firebase.json` and CI, and duplicated by the live `worker/` — it was a trap for anyone reading the repo. Recoverable from git history.
- **`EXPO_PUBLIC_GOOGLE_ADMIN_REFRESH_TOKEN` from `mobile/.env`**: Expo inlines `EXPO_PUBLIC_*` into the shipped bundle, so this put a long-lived KBC-admin credential inside every mobile build. Confirmed unused by any runtime code (only a one-time generator script referenced it) before removing. Low real-world impact since no mobile build was ever distributed.

### Security
- **Worker now verifies Firebase ID tokens**: `worker/` accepts either a Google OAuth access token (as `mobile/` sends) or a Firebase ID token (as `web/` sends). ID tokens are fully verified — RS256 signature against Google's published JWKs, plus `aud`/`iss`/`sub`/`exp`/`iat` with clock-skew tolerance — not merely decoded.
- **Secret scanning**: added `.gitleaks.toml` allowlisting the Firebase *web* API key, which is public by design (it ships in every web bundle and is retrievable via `firebase apps:sdkconfig`). Scoped to that exact key value, so any other secret in the same files is still caught.

---

## [Unreleased] — 2026-06-14

### Added
- **Membership waiver (Share Purchase for Lifetime Membership)**: new required waiver added to the onboarding flow. New members must sign the Share Purchase form before the Liability waiver. Includes mission, vision, values, agreement terms ($10 CAD share), and electronic signature consent. Stored as `waiverMembership` on the member profile.
- **Waiver gate — persistent tabs guard**: the tabs layout (`(tabs)/_layout.tsx`) now re-checks both waivers on every profile update. Any member missing either waiver is redirected immediately, regardless of how they reached a tab (deep link, back navigation, etc.). This is in addition to the existing one-time check in the root layout on login.
- **Waiver signed timestamp in Members panel**: the waiver rows in the member detail card now show the full date and time the waiver was submitted (e.g. "Jun 14, 2026, 3:42 PM").
- **Members panel — membership waiver row**: the Documents section now lists both the Share Purchase waiver and the Liability waiver for each member, with signed timestamp or "Tap to sign →" for each.

### Changed
- **Onboarding waiver sequence**: after completing the member setup form, new members are routed to the membership waiver first, then the liability waiver. Both must be signed before reaching Home. The root layout checks membership waiver before liability waiver.
- **Liability waiver — updated text**: section heading updated to "Electronic Signature Consent to Waiver" to distinguish it from the membership consent heading.
- **New member setup button**: "Continue to Waiver" renamed to "Continue to Membership Forms" to reflect the two-step signing flow.

---

## [Unreleased] — 2026-06-04

### Added
- **New member onboarding gate**: first-time Google sign-in (no existing Firestore profile) routes to a mandatory setup form (`/new-member-setup`) before entering the app. The form collects Legal Name*, Preferred Name, Phone, and Emergency Contact (Name*, Relationship*, Phone*). Email is locked to the Google account. The Firestore profile is created only on form completion — no document is written on sign-in alone.
- **Waiver gate on sign-in**: after the member setup step, users who have not signed the liability waiver are redirected to the waiver screen before reaching Home. Both onboarding steps use `router.replace` so back navigation is impossible during the mandatory flow.
- **Sign-in confirmation workflow — Pending sign-ins**: non-supervisor members' session sign-ins now create a `status: 'pending'` log entry. Supervisor-initiated sign-ins (their own or signing in others) bypass pending and are immediately confirmed.
- **Sign-in confirmation workflow — Supervisor ✓/✕ actions**: pending entries in the Sign-In Book show an orange "Pending" pill and present ✓ (confirm) and ✕ (deny) action buttons to supervisors/admins in place of the usual Edit/Delete buttons. Confirming writes `status: 'verified'`, `verifiedBy`, and `verifiedAt` to the log entry. Denying deletes the entry.
- **Verified sign-in label**: confirmed entries display a small green "✓ verified by [supervisor name]" line beneath the member name.
- **Daily sign-in limit**: one session sign-in per member per calendar day (resets at midnight local time). A second sign-in attempt for the same day shows an alert; no duplicate entry is created.
- **Daily limit reset on delete/deny**: deleting a sign-in entry or denying a pending one resets `lastSignInAt` on the member profile (if that was their only sign-in entry today), allowing them to sign in again.
- **Log Climb button — top of screen (Log Book tab)**: the floating "Log Climb" button has been moved from the bottom FAB to the top bar, alongside the location picker, filter, and summary icons. This reduces the vertical footprint of the header area.
- **Log Climb button — top of Climbs tab**: a "Log Climb" button now appears in the top bar of the Climbs (boulders) screen in both KBC and Personal modes. In Personal mode it opens the add-problem flow; in KBC mode it navigates to the Log Book tab.
- **Effort bar — Neutral label**: the effort bar now shows "Neutral" as a centered label between "Easy" and "Hard".
- **Token-expiry forced re-sign-in**: if the app has been in the background for ≥ 2 hours, it now forces the user back to the sign-in screen on resume to avoid stale-token Firestore errors. Additionally, if all token-refresh paths fail (expired refresh token + Google silent sign-in failure), the session is cleared immediately and the user is returned to login.

### Changed
- **Profile creation — deferred to onboarding form**: `getOrCreateProfile` replaced with `findOrLinkProfile` (returns `null` for brand-new users) + `createSelfRegisteredProfile` (called only when the onboarding form is submitted). Existing email-matched profiles (manually created before first Google sign-in) are still linked to the Firebase UID on first sign-in.
- **Member field rename — "Google Account Name" → "Legal Name"**: the locked `profile.name` field in the profile edit modal is now labelled "Legal Name" instead of "Google Account Name".
- **Delete sign-in — calendar-day reset logic**: the `lastSignInAt` reset after a delete now uses the calendar day (midnight boundary) instead of a rolling 24-hour window.
- **Calendar — Special Events on Home**: the Home screen now only shows events that were explicitly created as "Special Events" through the app (via the supervisor/admin add-event flow). Regular Google Calendar entries and supervisor climb sessions no longer appear in the "Special Events Today" section. Heading changed to "★ Special Events Today".
- **Default effort level**: effort defaults to the midpoint (Neutral / 50 %) instead of unset in both the KBC boulder log modal and the personal climb log modal.
- **KBC boulder log — Personal Grade removed**: the "Personal Grade" selector has been removed from the KBC boulder log modal. The established grade is still derived from the community average grade and stored internally.

### Removed
- **Boulder badges — "Others" category**: the emoji-themed badge group ("Joy", "Peaceful", "Pain", "Cry", "Anger", "Ego-Breaker", "Joke", "Outrageous", "OMG", "Love it", "Hate it", "Suffer") has been removed from both the app and the admin web interface.
- **Members — Remove Member**: the "Remove Member" button and its delete flow have been removed from the app. Member deletion can only be performed from the admin web panel.
- **Members — Admin Management**: the "Admin Management" button (linking to the `/admin-management` screen) has been removed from the Members tab in the app.

---

## [Admin Web] — 2026-06-03

Changes to the admin web panel at `kbc-app-admin.web.app`.

### Added
- **Phone & Emergency Contact fields** — member add form and edit modal now include Phone, Emergency Contact Name, Relationship, and Phone.
- **Waiver display in edit modal** — edit modal surfaces the member's waiver status: digital (signed in-app, with download PDF), uploaded PDF (with view link), or "No waiver on file". A PDF upload widget is present in all cases to upload a physical waiver scan.
- **Waiver PDF upload** — admins can upload a scanned waiver PDF to Firebase Storage (`waivers/{uid}.pdf`); the download URL is saved to the member's Firestore doc.
- **Sortable table columns** — all four tables (Sign-In Book, Members, KBC Climbs, Purchases) now support click-to-sort on any column, with ascending/descending toggle.
- **Access Pass Start date** — member add form and edit modal now include an "Access Pass Start" date field (`accessPassStart`), alongside the existing end date.
- **Season management** — new 📅 Seasons button in KBC Climbs opens a modal to add/remove boulder seasons. New seasons appear immediately in the Add Boulder season dropdown.
- **Grade bar drag interaction** — the setter-grade bar in Add Boulder is now a continuous drag slider. Click and drag anywhere along the bar to move the green pin; grade snaps to nearest of the 5 values.

### Changed
- **Tables auto-load** — all section tables load automatically when switching to their tab; "Load" buttons removed.
- **"Membership" renamed to "Access Pass"** — all membership-related labels in the members section now read "Access Pass Status", "Access Pass Start", "Access Pass End Date" to match app terminology.
- **Default new-member status** — "Inactive" is now pre-selected when adding a member.
- **Delete button moved** — "Delete" removed from the members table row; replaced by a full-width "⚠ Permanently Delete Member" button at the bottom of the edit modal.
- **SUP / ADM split into separate columns** — the combined "Roles" column is now two separate columns ("SUP", "ADM") with colour-coded badges.
- **Setter field made optional** — setter name is no longer required when adding a boulder. Season is now required.
- **Setter Email removed** — removed from the Add Boulder form; not used in the app.
- **Legal Name column no longer wraps** — `white-space:nowrap` applied to keep names on one line in the members table.
- **Vouchers removed from Purchases** — voucher redemptions are recorded in the Sign-In Book; removed from the purchase type dropdown and receipts filter.
- **Member status filter removed** — the all-members status filter dropdown has been removed from the Members tab.

### Fixed
- **Add Boulder button** — `openBoulderModal()` was using `style.display=''` which fell back to `display:none` in CSS. Fixed to `style.display='block'`.
- **Edit Member modal** — same `display:none` fallback bug fixed.
- **Gym floor plan wall scaling** — wall heights and Y-positions in the SVG floor plan were incorrectly scaled by width (100) instead of height (62), making all walls ~60% too tall. Recalculated from the app's exact `GYM_WALLS` fractions.
- **Add Boulder visual redesign** — grade bar, badge icon discs, and gym floor plan now visually match the app.

---

## [Infrastructure] — 2026-06-02

### Migration: personal account → KBC-owned accounts

Migrated all project infrastructure from personal account (`16asb2@gmail.com`) to
the KBC gym account (`kingstonboulderingcooperative@gmail.com`).

#### Firebase
- New Firebase project: `kbc-app-3307b` (project number `451887190936`)
- Registered Android app with package `com.kbc.app`
- Registered iOS app with bundle ID `com.kbc.app`
- Registered Web app (`kbc-app-admin`) for admin-web hosting
- Firestore security rules redeployed; `isSuperAdmin()` updated to KBC email
- `.firebaserc` updated to point to `kbc-app-3307b`

#### Google Cloud Console (`kbc-app-3307b`)
- Web OAuth 2.0 client: `451887190936-inusdgb37bg3n59n5unp9dobtf4lmqt7`
- iOS OAuth 2.0 client: `451887190936-1lk1q56has03h02fgjm9lliso5384blc`
- Desktop OAuth 2.0 client created for admin token script (one-time use)
- Admin refresh token re-obtained for `kingstonboulderingcooperative@gmail.com` via `scripts/get-admin-token.js`

#### Expo / EAS
- New Expo account: `kbc-climb`
- New EAS project: `kbc-climb/kbc` (ID `695c47fa-5eb2-4e32-a1c8-e789ddd3defc`)
- All `EXPO_PUBLIC_*` environment variables added to Expo dashboard

#### app.json
- Package name: `com.kbcscheduler.app` → `com.kbc.app`
- Slug: `kbc-scheduler` → `kbc`
- Scheme: `volunteerscheduler` → `kbc`
- iOS bundle identifier: `com.kbc.app` (added)
- iOS URL scheme: updated to new OAuth client
- EAS project ID: updated to new project

#### Cloudflare Worker (`kbc-admin-token`)
- Worker re-deployed under KBC Cloudflare account
- Worker URL: `https://kbc-admin-token.kingstonboulderingcooperative.workers.dev`
- Secrets set: `GOOGLE_ADMIN_CLIENT_ID`, `GOOGLE_ADMIN_CLIENT_SECRET`, `GOOGLE_ADMIN_REFRESH_TOKEN`
- `wrangler.toml`: `FIREBASE_PROJECT_ID` updated to `kbc-app-3307b`

#### Admin web (`admin-web/`)
- Firebase config updated to new project
- `WEB_CLIENT_ID` updated to new OAuth client
- `KBC_ADMIN_EMAIL` updated to `kingstonboulderingcooperative@gmail.com`

---

## [0.2.3] — 2026-05-29

### Added
- **Admin web app** (`admin-web/`): standalone admin tool hosted at `kbc-admin.web.app`. Accessible only to members with `isAdmin` or `isSupervisor` set on their Firestore profile. Sections:
  - **Logbook** — date-range table of sign-in entries; export as CSV, PDF, or save PDF to Google Drive.
  - **Members** — full member directory with status filter; export as PDF or save to Drive.
  - **Waivers** — lists all members with a signed liability waiver; generate individual PDFs or save all to Drive at once.
  - **Receipts** — filters logbook for purchase events (entries with "Purchased:" or "Voucher code:" in notes); generate a PDF receipt per entry.
  - **Backup** — full JSON snapshot of Firestore (members, logs, boulders); download locally or save to Drive.
  - **Google Drive integration** — "☁ Drive" button in the header triggers a one-time OAuth consent (GIS token client, `drive.file` scope). On first use, a `KBC Admin/` folder structure is created automatically in the signed-in user's Drive (`Logbook Exports`, `Member Reports`, `Waivers`, `Receipts`, `Backups`). Folder IDs are cached in `localStorage` to avoid redundant API calls.
- **Access Passes — Voucher option**: new "Voucher" entry in the access pass list. Selecting it shows a text input for the voucher number (confirm button disabled until filled). Logs `accessType: Voucher` and `notes: Voucher code: <code>` in the sign-in book; only updates `lastSignInAt` on the member profile (no membership fields changed).
- **Boulder quality votes — standalone field**: `boulder.qualityVotes: Record<uid, number>` replaces per-log quality storage. One vote per user, voted from the Boulder Overview modal (same pattern as grade votes and likes). The `setQualityVote()` service function handles optimistic updates and Firestore persistence.

### Changed
- **KBC grade bar — pink color**: lightened from `#e8559a` to `#f5a5c9` for better visual balance across the 5-color grade spectrum.
- **KBC grade bar — community average marker**: changed from orange (`#FF6600`) to solid yellow (`#FFE600`), matching the effort bar marker color.
- **Effort bar marker**: restructured from inside the track (clipped by `overflow: hidden`) to a sibling View using the same flex-based absolute positioning as the grade bar marker. Marker now extends 2 px above and below the track on both ends.
- **Boulder Overview — Personal Comments position**: moved to the bottom of the overview modal, after the Personal Climb Log section (previously appeared before community badges).
- **Boulder Overview — Quality votes source**: star rating in the overview now reads from `boulder.qualityVotes` directly with local optimistic state; log-entry quality data is no longer used for community display. Quality input removed from the log entry modal entirely.

---

## [Unreleased] — 2026-05-20

### Added
- **Boulder List — Camera icon on cards**: a 📷 indicator appears in the top-right of any ClimbCard that has a photo stored, so photo availability is visible without opening the problem.
- **Boulder Edit — Admin grade vote deletion**: admins and supervisors can tap ✕ next to any individual grade vote (including the setter's initial vote) to remove it. Changes apply immediately without requiring a form save.
- **Personal Climb Log — Photo field**: the Edit Climb form now includes a photo picker and preview (base64, quality 0.4). Photos persist across app reinstalls because they are stored as base64 data URIs rather than local file paths.
- **Boulder photos — Pinch-to-zoom**: tapping a boulder photo opens a full-screen viewer with pinch-to-zoom, pan, and double-tap-to-zoom-reset gestures (Reanimated 4 + RNGH 2). Single-tap closes the viewer.

### Changed
- **Grade bar — Community average marker**: color changed from fluorescent green to bright orange (`#FF6600`) to contrast with both the bar colors and the user's own vote marker (teal green).
- **Boulder Overview — Photo height**: preview image height reduced from 220 px to 140 px so more of the overview card content is visible without scrolling.
- **Boulder Edit — Field order**: form reorganized top-to-bottom as: boulder number → name → tape color → setter → location → grade bar → grade votes list → photo → badges. Discussion section removed.
- **Boulder Edit — Badges**: badge grid is always expanded; collapsible dropdown removed.
- **Boulder Edit — Close returns to Overview**: dismissing or saving the edit form returns to the Boulder Overview card instead of dropping back to the list.
- **Boulder Overview — "Ascent Log" → "Personal Climb Log"**: section renamed and now shows only the current user's own entries on a white background.

### Fixed
- **Boulder photos going black**: replaced ephemeral `file://` URIs (invalidated on every EAS rebuild) with base64 data URIs stored directly in Firestore. Existing photos stored as `file://` paths display as blank; re-uploading restores them.
- **Climb Log edit — Location field blank**: modal re-initialisation was using a render-time `useRef` mutation that is silently skipped under React New Architecture's concurrent renderer. Replaced with `useEffect([editingClimb?.id, visible])`, which reliably runs after the commit phase.

---

## [Unreleased] — 2026-05-19

### Added
- **Climb Log — Sort bar**: horizontal chip row (↓ Date, ↑ Date, A–Z, Z–A, ★ Stars) above the list; replaces the sort option that was buried in the filter modal. Sort is preserved when opening/closing the filter modal.
- **Climb Log — Date section dividers**: when sorted by date, entries are grouped under "Today", "Yesterday", or full weekday + date headers. Other sort modes show a flat list.
- **Climb Log — `userName` saved on new entries**: display name is now stored on every new `climbLogs` document so the Ascent Log table in boulder overviews can show real names instead of anonymous fallbacks.
- **Boulder Overview — Personal Comments panel**: shows the current user's own climb notes with timestamps; other users' notes are not visible here.
- **Boulder Overview — Stats banner**: side-by-side "My" and "Total" sent/attempt counts.
- **Boulder Overview — Ascent Log table**: per-user log of all sends and attempts with timestamps; displays the actual name for new entries, "Member …xxxx" fallback for older ones.
- **Boulder List — User sents/attempts on cards**: fluorescent-green send/attempt counts shown on each ClimbCard for the current user.
- **Boulder List — "Only unsent" filter**: hides problems the current user has already sent.
- **Boulder Edit — Grade votes table**: visible to the problem owner and admins; lists every grade vote with a color-coded grade chip.

### Changed
- **Grade bar marker**: community-average marker changed from red to fluorescent green (`#AAFF00`), 4 px wide, extends 2 px beyond the bar height on both ends so it is slightly taller than the bar.
- **Boulder List — scroll position preserved**: returning from a boulder overview no longer resets the list scroll position or clears active filters.
- **Climb Log — Personal Grade field removed**: the per-entry personal grade input has been removed from the log entry form (existing stored data is preserved).
- **Climb Log — Filter count**: sort order no longer counts as an active filter (it lives in the always-visible sort bar instead).

### Fixed
- **Climb Log — Sector/area not saved on edit**: opening an existing log entry now correctly pre-selects and saves the stored sector/area instead of always defaulting to the first one.
- **Firebase 401 after inactivity**: `getFirebaseToken()` now returns the cached (still-valid) token as a fallback when all refresh paths fail, rather than returning `null` and sending unauthenticated requests.
- **Calendar join — legacy events lose supervisor name**: joining a supervisor session that predates participant tracking no longer overwrites the original supervisor; participants are reconstructed from the event title before appending the new joiner.
- **Calendar cancel — name not removed from title**: leaving a session now correctly filters participants by both UID and display name, handling both tracked and legacy (title-reconstructed) entries; the event title is rebuilt without the cancelled user.
- **Calendar join — supervisor badge**: users who are supervisors and join a session are correctly labelled `(super)` in the rebuilt event title.

---

## [0.2.x] — previous

### Fixed
- **Google Sign-In `DEVELOPER_ERROR` on dev builds** — EAS creates a separate keystore per Android package name. The SHA-1 for `com.kbcscheduler.app.dev` was not registered in Firebase, causing sign-in to fail immediately on development builds. Fixed by registering the correct SHA-1 for each package in Firebase Console and re-downloading `google-services.json`.
- **Firebase UID vs Google user ID mismatch** — `context/auth.tsx` was storing the Google user ID as `user.id`, but Firestore rules compare against the Firebase Auth UID (`localId` from Identity Toolkit). Fixed by extracting `localId` from the `signInWithIdp` response.
- **Race condition on sign-in causing 403s on first load** — `setUser()` was called before `exchangeGoogleIdToken()` completed. Fixed by registering the auth bridge and storing the Firebase token before calling `setUser()`.
- **`personalProblems` collection returning 403** — missing `authBridge` import and missing Firestore security rule. Fixed both.
- **`google-services.json` OAuth client entries** — both Android apps now have the correct SHA-1 Android OAuth clients alongside the shared web client.

### Changed
- **Log form parity across all entry points** — `BoulderLogModal` and `PersonalLogModal` now expose the same fields as the Log Book form, including attempts, quality star rating, badges, and the `EffortBar` continuous slider (replacing string-based Easy/Medium/Hard/Impossible chips).
- **Auto-fill on Climbs-tab log forms** — location, area, name, and grade are pre-populated from the boulder/problem definition.
- **Build configuration** — `app.config.js` and `app.json` aligned with EAS project ID and Android package variants.

---

## [0.2.0] — 2025-05-12

### Added
- Boulder summary screen with bar charts of personal climb history.
- Setter badge votes on boulder detail.
- EAS build workflow with Firebase App Distribution for internal preview builds.

### Fixed
- Badge list display bug.
- Community grade voting decoupled from personal grade.
- Log button added to boulder Overview modal.
- 5-box personal grade selector in climb log.
- `orderBy` removed from Firestore equality-filter queries (requires composite index — sorted client-side instead).
- Sort bar layout fixes.
- UI polish and sign-in history fixes.
