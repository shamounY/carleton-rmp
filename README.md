<h2 align="center">Carleton Central+</h2>

<p align="center">
  <img src="assets/icons/icon128.png" alt="Carleton Central+ logo" width="128" height="128">
</p>

A Chrome extension for Carleton Central: Rate My Professors ratings, conflict flags, filters, inline course details, a schedule planner, and calendar (.ics) export. It never registers or drops courses.


## Features

### Schedule planner
Open it from the popup ("Open Schedule Planner"). It opens on the term of the worksheet you're viewing.
- Add courses, or import your registered classes for the term
- Generates conflict-free timetables, including linked tutorials and labs
- Ranks schedules by professor rating, days off, few gaps and short walks between classes, within an earliest-start / latest-end window
- Open sections only, work around your registered classes, and block out times you're busy
- Lock a section to keep it in every schedule, or exclude it (excluded sections are listed in the sidebar with an Include button)
- Copy CRNs, export to `.ics`, or open the worksheet with the CRNs ticked (you still click Save yourself)

### On Carleton Central
- **RateMyProfessors ratings** next to each instructor in search results, with a hover card showing overall quality, number of ratings, difficulty, would-take-again, a link to the RateMyProfessors page and a search for the prof's Carleton profile
- **Conflict flags** against your registered schedule
- **Filter and sort bar** and **inline course details** on search results, with "+ Planner" buttons
- **Building map links** for class locations
- **Term view**: a colour-coded weekly grid of your registered classes with rooms and walking warnings
- **Calendar export**: "Export to calendar (.ics)" on the Student Timetable / Detail Schedule pages, with breaks, holidays and Monday-schedule days handled (Fall 2026 and Winter 2027)

### Popup
- Turn each Central feature on or off (open Central pages pick up changes when reloaded)
- Light/dark theme, which the rating cards follow too

Professor names are matched to RateMyProfessors with fuzzy matching, and ratings are cached for 7 days. The extension never registers or drops courses.

## Installation

### For Users

Download from the Chrome Web Store: https://chromewebstore.google.com/detail/carleton-rmp/pbefhmhjgccbpifkphfhlbheeeifkplh

### For Developers

1. Clone this repository:
```bash
git clone https://github.com/shamounY/carleton-central-plus.git
cd carleton-central-plus
```

2. Install dependencies:
```bash
npm install
```

3. Build the extension:
```bash
npm run build
```

4. Open Chrome and navigate to `chrome://extensions/`

5. Enable "Developer mode" in the top right corner

6. Click "Load unpacked" and select the `dist` folder

Run `npm test` for the parser, solver and ICS tests (fixtures live in `tests/fixtures`).

## Usage

1. **Search** for courses on Carleton Central as you normally would
2. **Read the ratings**: each instructor gets a score with a coloured dot:
   - 🟢 Green (4.0–5.0)
   - 🟡 Yellow (3.0–3.9)
   - 🔴 Red (below 3.0)
   - "No rating" when RateMyProfessors has no match
3. **Hover** a rating for the full card
4. **Plan** a term: click "+ Planner" on a course, or open the planner from the popup, then lock, exclude and export until you have a timetable you like
