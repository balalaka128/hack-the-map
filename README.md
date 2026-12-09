# Hack the Map

A map of help for people living on the street in Barcelona, built for Arrels Fundació.

**Live: [htm-mapa.vercel.app](https://htm-mapa.vercel.app)** · Open it and use it. There is no sign-up.

| | |
|---|---|
| ![Hack the Map on a phone](docs/screenshots/phone.png) | ![The map on a computer](docs/screenshots/desktop.png) |

## The problem

Arrels Fundació has worked with people on the streets of Barcelona since 1987. Its paper street guide lists 40 resources and 76 basic services. You can walk into all of them, with no appointment. But the guide is made by hand once a year, and only in Spanish. Opening hours change, and after a few months the paper is wrong.

For a person new on the street, this is hard. Where can I shower? Where can I eat, rest, keep my things? Some people have no phone or internet. Some do not speak Catalan or Spanish.

## What it does

Hack the Map shows, on one map, where a person on the street can eat, shower, rest, keep belongings, see a doctor and get social services.

**Find a place.** The home screen has five groups of services. Each has a colour and a shape, so the map works without colour too. Filter by service or by district (Barcelona's 73 neighbourhoods). Social services always stay visible.

**Know if it is open.** A filled icon means open now. An outline means closed. **Open near me** shows what is open now, close to you. **Time of the week** shows another moment, for example Tuesday evening.

**Plan the day.** In **My day**, pick your needs, for example Food then Shower. The app builds a route: first eat, then shower.

**See the details.** Each place card shows the address, services, opening hours, conditions and a link to Google Maps.

**Use it your way.** Seven languages: Spanish, Catalan, English, French, Arabic (right to left), Romanian and Urdu. **Pictures only** mode shows big pictures. After the first visit, it works offline on the phone. No sign-up, no email.

**Take it on paper.** **My guide as PDF** makes a black and white A4 sheet with a map, the date and a QR code. A social worker can print it for a person who has no phone.

## For Arrels staff

An organisation updates its own place card in the staff panel, with no programmer. In the demo, the snack at Cas Baluard changes to end at 19:30, not 18:30. The change is sent for review, and the app keeps the old information until the Arrels team approves and publishes it. Only checked information reaches the street. Automation helps, but never replaces this human check.

Staff also get:

- **What can you do?**, a screen where volunteers say how they can help. Arrels decides how to use it.
- **A map of gaps**, which shows where help is missing. Only staff can see it.

## Data

Two sources: the Arrels street guide, and Barcelona city council open data (social canteens, public toilets, drinking fountains, libraries with Wi-Fi and charging, climate shelters, social services, neighbourhood boundaries). A Python script builds the data offline. No server, no API keys.

## Hackathon

Hack the Map was built in one day at the Hack the Map hackathon in Barcelona on 28 November 2026, on a challenge set by Arrels Fundació. It won 2nd place, one point behind first.

## Who made it

I built Hack the Map: the research, the idea, the data, the design, the code, the staff panel and the pitch.

The place data comes from Arrels Fundació and Barcelona open data.

## Run it

```bash
npm install
npm run dev      # local app
npm run data     # rebuild the map data from data/raw (Python 3.12, uv)
npm test         # tests
uv run pytest    # data tests
npm run build    # production build in dist/
```

Built with Vite, TypeScript and Leaflet on OpenStreetMap; the data build is Python.
