# Earth Now · 地球遥测

[**Live demo**](https://utwelve.github.io/Earth-now/) · [Data & licences](CREDITS.md)

An interactive WebGL 2 globe with volumetric forecast clouds, seasonal imagery and orbital tracks. Select a point of interest to inspect local weather, earthquake reports or satellite positions.

![Earth Now showing city weather and points of interest across the Asia-Pacific region](docs/earth-now.webp)

## Run locally

```sh
git clone https://github.com/UTwelve/Earth-now.git
cd Earth-now
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000) in a WebGL 2 browser. No build step or API key required.

## Data

ECMWF IFS drives cloud cover and wind. NASA Blue Marble and VIIRS provide seasonal surfaces and night lights. The globe displays a dated snapshot until online data is available. Wind-driven cloud motion is illustrative.

For non-commercial use. See [attribution and dataset terms](CREDITS.md).
