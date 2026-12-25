# Crack a Window

On a smoky day, which hours should you open your windows? Crack a Window shows the next 24 hours as a row of 24 shuttered windows, lets you drag across them to open or shut each hour, and redraws the indoor PM2.5 and CO2 of a modelled room as you go.

**Live:** https://harithnabilf.github.io/crack-a-window/

## How to use it

1. Pick a place: Kuala Lumpur (live forecast, the default), Delhi (live forecast), New York on 7 June 2023 (saved data from a wildfire smoke day), or search for any city.
2. The sky behind each window is tinted by that hour's outdoor PM2.5.
3. The page starts with every window shut. Drag across the windows, or use Tab and Enter, to open or shut hours yourself. The indoor PM2.5 and CO2 charts follow.
4. Set the number of people, the room size and your "stuffy" CO2 line. The defaults are 2 people, 80 m3 and 1200 ppm.
5. Press "Find the best hours" to flip the wall to the best schedule. It then follows your changes to the room and place until you move a window yourself. The table compares it with yours, with open all day and with shut all day.

## The room model

`engine.js` treats the room as one well-mixed box and steps it hour by hour. Outdoor PM2.5 is held constant inside each hour, so each hour has an exact solution.

| Quantity | Windows shut | Windows open |
|---|---|---|
| Air changes per hour | 0.5 | 3 |
| Share of outdoor PM2.5 that gets through | 80% | 100% |

Other fixed values: PM2.5 settles indoors at 0.39 per hour, outdoor CO2 is 425 ppm, and each person breathes out 0.018 m3 of CO2 per hour. The room starts as if the windows had been shut, with CO2 half way between outdoors and your stuffy line.

## How the search works

There are 2^24 = 16,777,216 ways to open or shut 24 windows. The search ranks them by two rules, in this order:

1. fewest hours that end above your CO2 line;
2. then the lowest average indoor PM2.5.

If the room is so crowded that even open windows go over your line, the page shows open all day instead, because sealing that room would be the worst advice.

The search walks the schedules as a tree, one hour per level. At each step it works out the least PM2.5 the remaining hours could possibly add. If that cannot beat the best full schedule found so far, it drops the branch. Nothing that could win is dropped, so the answer is the same as checking every schedule. It runs in your browser.

For the saved New York day with the default settings:

| Schedule | Average indoor PM2.5 | Hours above 1200 ppm CO2 |
|---|---|---|
| Shut all day | 28.6 ug/m3 | 22 |
| Best schedule (6 hours open) | 39.3 ug/m3 | 0 |
| Open all day | 56.7 ug/m3 | 0 |

## Run it

There is no build step and nothing to install. Serve the folder with any static server, for example:

```
python -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` straight from disk will not work, because browsers block JavaScript modules on `file://`.

Tests (Node.js 20 or newer):

```
node --test
```

They include a full check of all 16,777,216 schedules for the New York day, written separately from `engine.js`, which must match the search.

## Files

| Path | What it is |
|---|---|
| `index.html`, `style.css` | the page and its styles |
| `app.js` | the interface: windows, charts, places, forecast loading |
| `engine.js` | the room model and the search, no dependencies |
| `data/samples.json` | saved PM2.5 series: New York, and a Kuala Lumpur forecast used only if the live one cannot be reached |
| `test/` | tests for the engine |
| `docs/MODEL.md` | every number in the model, its source, and what the model leaves out |
| `docs/` | also the Devpost and YouTube text |

## Data and credits

- PM2.5: [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), CC BY 4.0, no key needed. The underlying data comes from the Copernicus Atmosphere Monitoring Service (CAMS), run by ECMWF: the global model, plus the European model for places in Europe.
- City search: [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api), CC BY 4.0, with location data from GeoNames.
- Fonts: Google Fonts, Bricolage Grotesque.
- Hosting: GitHub Pages.

## Limits

- The outdoor numbers come from a model, not a sensor on your street. Outside Europe the grid is about 45 km wide and the model works in 3-hour steps, so the hourly values between them are filled in by the API.
- The room is one box with fixed air change rates. Wind, building height, other rooms, air purifiers, cooking and smoking are not modelled.
- An hour counts as stuffy if CO2 is above the line at the end of that hour.
- CO2 is used here as a sign of stale air. The stuffy line is your choice, not a medical limit.
- The New York times are in UTC-5, as the API returned them. New York clocks were one hour ahead of that in June, so the hour labelled 12 am was 1 am there.
- Never shut a room tight with a charcoal, gas or kerosene burner running. Carbon monoxide can kill, and it is not modelled here.
- This is information, not medical advice. In heavy smoke, follow your local health authority.

## How it was built

Built on 25 December 2026 for GenHacks by Harith Nabil, a Year 1 Software Engineering undergraduate at UKM, Malaysia, working solo. Claude Code with AI agents wrote most of the code, copy and video under Harith's direction and approval. No AI model runs inside the app, and no template was used.

## License

MIT. See [LICENSE](LICENSE).
