<h2 align="center">Carleton Central+</h2>

<p align="center">
  <img src="assets/icons/icon128.png" alt="Carleton RMP Logo" width="128" height="128">
</p>

A Chrome extension for Carleton Central: Rate My Professors ratings, conflict flags, filters, inline course details, a schedule planner, and calendar (.ics) export. It never registers or drops courses.

## Screenshots

<p align="center">
  <img src="assets/screenshots/main-view.png" alt="Rating badges shown on Carleton Central" width="1000">
  <br>
  <em>Rating badges displayed next to professor names</em>
</p>

<p align="center">
  <img src="assets/screenshots/tooltip-demo.png" alt="Detailed rating tooltip" width="400">
  <br>
  <em>Hover tooltip showing detailed professor information</em>
</p>

<p align="center">
  <img src="assets/screenshots/popup.png" alt="popup" width="400">
  <br>
  <em>Popup that appears when you click the extension icon</em>
</p>


## Features

- **Schedule planner** (popup, "Open Schedule Planner"): add courses, generate conflict-free timetables with linked tutorials/labs, rank by professor rating, days off, time window, gaps and walking distance, lock/exclude sections, copy CRNs, export `.ics`, or open the worksheet with the CRNs ticked (you still Save As yourself)
- **Calendar export**: "Export to calendar (.ics)" on the Student Timetable / Detail Schedule pages, with breaks, holidays and Monday-schedule days handled (Fall 2026 and Winter 2027)
- **Search results**: conflict flags against your schedule, filter/sort bar, inline course details, "+ Planner" buttons, building map links
- **Term view**: colour-coded weekly grid of your registered classes with rooms and walking warnings
- Per-feature on/off toggles in the popup
- Displays professor ratings and reviews from Rate My Professors
- Caches professor data for improved performance (7-day cache)
- Seamless integration with Carleton's course registration system
- Automatic professor name matching with fuzzy search
- Dark/Light mode support
- Hover tooltips with detailed professor information
- Star rating visualization

## Installation

### For Users

Download from Chrome Store: https://chromewebstore.google.com/detail/carleton-rmp/pbefhmhjgccbpifkphfhlbheeeifkplh

### For Developers

Run `npm test` for the parser/solver/ICS tests (fixtures live in `tests/fixtures`).


1. Clone this repository:
```bash
git clone https://github.com/yourusername/carleton-rmp.git
cd carleton-rmp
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

## Usage

1. **Navigate** to the Carleton Central course selection page
2. **Search** for courses as you normally would
3. **View ratings** - Professor names will show color-coded rating badges:
   - 🟢 Green (4.0-5.0): Excellent ratings
   - 🟡 Yellow (3.5-3.9): Good ratings  
   - 🟠 Orange (2.5-3.4): Average ratings
   - 🔴 Red (1.0-2.4): Poor ratings
   - ⚪ Gray (N/A): No ratings available
4. **Hover** over rating badges to see detailed information including:
   - Overall rating and star visualization
   - Difficulty level
   - "Would take again" percentage
   - Number of reviews
   - Direct link to RateMyProfessors page
