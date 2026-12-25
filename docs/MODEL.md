# The room model, its numbers, and where they come from

The code is `engine.js`. If this page and the code ever disagree, the code is what runs.

This is information, not medical advice. If officials tell you to stay indoors with windows shut, follow them, not this page.

## Equations

One room, air fully mixed, stepped one hour at a time.

    PM2.5:  dC/dt = a * P * Cout - (a + k) * C
    CO2:    dC/dt = a * (Cout - C) + G / V

- `C` is the indoor level and `Cout` the outdoor level for that hour (PM2.5 in ug/m3, CO2 in ppm)
- `a` is air changes per hour. It has one value for windows shut and one for windows open
- `P` is the share of outdoor particles that make it inside with the incoming air
- `k` is the rate at which particles settle onto surfaces
- `G` is the CO2 people breathe out (people x 0.018 m3/h, times 1,000,000 to give ppm) and `V` is the room volume

Outdoor PM2.5 is held constant inside each hour, so each hour has an exact solution. With loss rate `r` (`a + k` for PM2.5, `a` for CO2) and steady level `Ceq`:

    end of hour  = Ceq + (Cstart - Ceq) * exp(-r)
    hour average = Ceq + (Cstart - Ceq) * (1 - exp(-r)) / r

    Ceq for PM2.5 = a * P * Cout / (a + k)
    Ceq for CO2   = Cout + G / (V * a)

Start of the day: PM2.5 begins at the shut-window steady level for the first hour, and CO2 begins half way between outdoors and the stuffy line. Both are assumptions, because the app cannot know what your room was like beforehand.

An hour counts as stuffy if CO2 at the end of that hour is above the line. The search looks for the schedule with the fewest stuffy hours, then the lowest 24-hour average of indoor PM2.5. It is an exact search of this simplified model. That does not make it an exact prediction of your room.

## Parameters

| Parameter | Value in the code | Where it comes from |
|---|---|---|
| PM2.5 settling rate, `k` | 0.39 per hour | Ozkaynak et al. 1996, fitted to the PTEAM study of homes in Riverside, California. We read the values in Table 2 of the [EPA SHEDS-PM paper](https://archive.epa.gov/heasd/archive-dears/web/pdf/exposure-model-for-pm.pdf), which lists 0.27 per hour for day and 0.39 for night. We use the night value all day. Other studies vary a lot: [this LBNL study](https://eta-publications.lbl.gov/sites/default/files/lbnl-51631.pdf) found 0.1 to 5 per hour depending on particle size (0.1 to 10 um). |
| Particles getting in, windows shut, `P` | 0.8 | Our round assumption, inside the published range. The same EPA table lists 1.00 (day) and 0.89 (night). The [LBNL paper](https://eta-publications.lbl.gov/sites/default/files/lbnl-51631.pdf) found 0.3 to 1 depending on particle size, and quotes 0.85 for PM2.5 in five homes (Chao and Tung 2001). A leaky home may be closer to 1. |
| Particles getting in, windows open, `P` | 1 | Assumption: an open window filters nothing. |
| Air changes, windows shut | 0.5 per hour | Rounded. Howard-Reed, Wallace and Ott (2002) measured averages of about 0.37 and 0.41 per hour in two US houses with windows and doors closed ([abstract](https://pubmed.ncbi.nlm.nih.gov/15143789/)). A year in one occupied house averaged 0.65, windows open or not ([NIST summary](https://www.nist.gov/node/627096)). |
| Air changes, windows open | 3 per hour | Upper end of what those studies saw. In the year-long study, open windows gave up to 2 per hour for long periods and up to 3 for a few hours ([NIST summary](https://www.nist.gov/node/627096)). In the two-house study, opening several windows added 0.10 to 2.8 per hour ([abstract](https://pubmed.ncbi.nlm.nih.gov/15143789/)). Opening a single window added at most 0.80 per hour in one house and 1.3 in the other, so one window may do much less than we assume. |
| CO2 per adult | 0.018 m3 per hour (0.0050 L/s) | Rounded. [NIST Technical Note 2213](https://doi.org/10.6028/NIST.TN.2213) lists 0.0053 L/s for a 40-year-old man and 0.0042 for a 40-year-old woman at light activity (1.3 met), and an average of 0.0036 for two adults asleep. So the model overstates CO2 overnight. |
| Outdoor CO2 | 425 ppm | [NOAA global monthly mean](https://gml.noaa.gov/ccgg/trends/global.html): 425.14 ppm for September 2026. City air is often higher. |
| Room and people | 80 m3 and 2 people on the page | Assumptions you can change. `engine.js` has its own fallback values (75 m3, 3 people, 1400 ppm), used only when the caller sends none. |
| Stuffy line | 1200 ppm on the page | A comfort setting we picked, not a health limit. See below. |
| Outdoor PM2.5 | hourly forecast | [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), using CAMS model data. The global model has a grid of about 45 km and 3-hourly data. The European one has about 11 km and hourly data. |

What these values do together: held steady for long enough, indoor PM2.5 settles at 45% of the outdoor level with windows shut and 88% with them open. For comparison, EPA says indoor PM2.5 is around [55% to 60% of outdoor levels](https://www.epa.gov/wildfire-smoke-course/strategies-reduce-exposure-indoors) in smoke with doors and windows closed and no air cleaner. The model may therefore be too kind to a shut room. Two people in 80 m3 with windows shut settle at about 1,325 ppm of CO2, and at 575 ppm with windows open.

## The PM2.5 reference level

The World Health Organization's 2021 guideline for PM2.5 is 15 ug/m3 as a 24-hour average and 5 ug/m3 as a yearly average ([values quoted by the UK's COMEAP](https://www.gov.uk/government/publications/comeap-statement-response-to-who-air-quality-guidelines-2021/comeap-statement-response-to-publication-of-the-world-health-organization-air-quality-guidelines-2021)). The 24-hour value is meant to be exceeded on no more than 3 to 4 days a year. Being under it does not mean there is no risk, and one hour above 15 is not the same as a day above it.

## What the CO2 line does and does not mean

CO2 is used here as a sign of how much fresh air the room is getting for the people in it. At 1,000 to 1,400 ppm it is not a poison alarm.

- ASHRAE, the body behind widely used ventilation standards, says its standards contain no CO2 limits based on health and comfort, and that the common claim that Standard 62.1 requires staying under 1,000 ppm is incorrect. It calls the evidence for direct effects of CO2 at common indoor levels inconsistent ([ASHRAE brief](https://www.ashrae.org/file%20library/about/government%20affairs/public%20policy%20resources/briefs/ppib-indoor-co2.pdf)).
- The familiar 1,000 ppm figure goes back to whether visitors walking in find body odour acceptable ([Persily and Polidoro, NIST](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=931555)).
- Low CO2 does not mean clean air. On a smoky day an open window gives low CO2 and high PM2.5, which is the trade-off this app shows.

## The basic advice is not ours

- EPA on wildfire smoke: "When the air quality improves, even temporarily, air out your home by opening windows" ([Wildfires and Indoor Air Quality](https://www.epa.gov/emergencies-iaq/wildfires-and-indoor-air-quality-iaq)).
- EPA also says to stay inside with doors and windows closed during smoke, and to use the cleaner breaks in a long smoke event to let better air in ([Reduce Your Smoke Exposure](https://www.epa.gov/wildfires/reduce-your-smoke-exposure)).

The app adds one thing to that advice: a worked guess at which hours those are.

## What this model leaves out

- **Carbon monoxide.** Never seal a room with a fuel-burning heater, stove, grill or generator running in it. The app does not model carbon monoxide, and it can kill. CDC says never to burn charcoal or use a portable gas camp stove indoors ([CDC](https://www.cdc.gov/carbon-monoxide/about/index.html)).
- **Heat, humidity and rain.** A shut room can become dangerously hot. If you cannot stay cool with windows shut, EPA says to seek shelter elsewhere. The app does not weigh this for you.
- **Indoor sources.** Cooking, smoking, candles, incense and mosquito coils are ignored. Any of them can matter more than the window.
- **Purifiers and filters.** No air cleaner, filtered air conditioning or mask is modelled. With a good purifier the best schedule could be different.
- **Changing air flow.** Real air change depends on wind, indoor and outdoor temperature, and how far the window opens. We use two fixed numbers.
- **More than one room.** Air is treated as fully mixed in one room, with no doors, corridors or neighbours.
- **People coming and going.** The same number of adults is assumed all day, awake and lightly active. Children, sleep and exercise are ignored.
- **A real sensor.** The outdoor numbers are a model forecast averaged over a large grid cell. A busy road, a nearby fire or a hill will not show up. Check a local monitor if there is one.
- **Other pollutants.** Ozone, nitrogen dioxide, smoke gases, pollen and particles larger than PM2.5 are not considered.
- **Your home.** Nothing here was calibrated against measurements in a real room. Treat the indoor numbers as a way to compare schedules, not as readings.
