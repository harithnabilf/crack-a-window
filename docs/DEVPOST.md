# Crack a Window

**Tagline:** Drag open the next 24 hours like a row of windows and see which ones bring fresh air with the least smoke.

**Track:** Healthcare & Environmental

**Built with:** javascript, html, css, node.js, open-meteo, github-pages, google-fonts, claude-code

**Live:** https://harithnabilf.github.io/crack-a-window/
**Code:** https://github.com/harithnabilf/crack-a-window

---

It is a smoky day and the room is getting stuffy. Which hours should you open the windows?
Drag across 24 shuttered windows, one per hour, and watch the modelled PM2.5 and CO₂ in your room change as you open and shut them.

## Inspiration

In some years, smoke from land and forest fires in the region brings haze to Malaysia, and the usual advice is to shut the windows. But people in a shut room keep breathing out CO₂, and the air goes stale. The [US EPA's wildfire smoke guidance](https://www.epa.gov/emergencies-iaq/wildfires-and-indoor-air-quality-iaq) also says to air out your home when the air improves, even for a while. An air quality number tells you how bad it is outside. I wanted something that helps you pick the hours.

## What it does

Each window is one of the next 24 hours, and the sky behind it is tinted by that hour's outdoor PM2.5 forecast. You set the people, the room size and the CO₂ level you call stuffy. Kuala Lumpur loads first, and you can search for any city.

"Find the best hours" gives the schedule with the fewest hours above your stuffy line, then the lowest average indoor PM2.5. If a room is so crowded that even open windows go over your line, it says so and shows open all day, because sealing that room would be bad advice. When the plan opens a window in smoky hours, it warns you to follow officials first.

Try New York on 7 June 2023, a wildfire smoke day. With 2 people, 80 m³ and a 1200 ppm line, the model gives:

- **Shut all day:** 28.6 µg/m³ indoors on average, but 22 of 24 hours above the line.
- **Open all day:** 56.7 µg/m³, none above.
- **Best schedule, 6 hours open:** 39.3 µg/m³, none above.

## How I built it

It is plain HTML, CSS and JavaScript with no build step. PM2.5 comes from Open-Meteo. The room is a mass-balance model solved exactly for each hour, and the search runs in the browser. Every number in the model, with its source or a note saying it is an assumption, is in [docs/MODEL.md](https://github.com/harithnabilf/crack-a-window/blob/main/docs/MODEL.md). I directed Claude Code and AI agents, which wrote most of the code.

## Challenges

There are 16,777,216 ways to open or shut 24 windows. The search walks them as a tree and drops a branch only when it cannot beat the best schedule found so far, so the answer is exact.

PM2.5 and CO₂ also have different units, so one combined score would hide a choice. The search ranks them instead, and you set the CO₂ line.

## Accomplishments

The tests include a separate check of all 16,777,216 schedules for the New York day, with no shortcuts. It finds the same best result as the search.

## What I learned

Of the three New York schedules, shutting everything has the least smoke and the stalest air. The useful question is which few hours to open.

## What's next

- Let people set how leaky their home is. The air change rates are fixed today.
- Add an air purifier to the room model.
- Compare the model with a real indoor sensor. I have not done that yet.

The forecast is modelled on a coarse grid, not measured on your street. This is information, not medical advice.

## Everything used in this project

- **Open-Meteo Air Quality API:** hourly PM2.5, live and archived. CC BY 4.0. The data comes from the Copernicus Atmosphere Monitoring Service (CAMS), run by ECMWF: the global model, plus the European model for places in Europe.
- **Open-Meteo Geocoding API:** city search. CC BY 4.0, with location data from GeoNames.
- **Google Fonts:** Bricolage Grotesque.
- **GitHub Pages:** hosting.
- **Claude Code with AI agents:** wrote most of the code, copy and video under my direction and approval.
- **Microsoft Edge text-to-speech, through the edge-tts package:** the video narration. It is a synthetic voice, not mine.
- **playwright-core, ffmpeg and Pillow (Python):** recording and editing the video.
- **Node.js:** running the tests.

No template was used. No AI model runs inside the app. The project was started on 25 December 2026.
