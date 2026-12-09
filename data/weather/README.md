# Musi corridor weather cache

The cache contains 24 hourly forecasts from Open-Meteo. The query requested the point at longitude 78.47° E, latitude 17.375° N, inside the Musi study area. The API selected a nearby forecast grid point. See `provenance.json` for the exact coordinates, capture time, validity window, and original response hash.

`musi_hourly.json` follows the version 1 weather sample contract. `observed_at` is the time the forecast was retrieved. `valid_at` is the forecast hour in UTC. Precipitation is in millimetres for the preceding hour, probability is a percentage, and wind speed is in km/h at 10 metres. The offline scenario consumes these values as cached context. The bridge closure is injected separately by the simulation.

To reproduce the normalized cache without network access, pass the recorded capture timestamp to the converter:

```sh
python3 backend/app/tools/weather_fixture.py data/weather/open_meteo_musi_raw.json \
  "$(python3 -c 'import json; print(json.load(open("data/weather/provenance.json"))["retrieved_at"])')" \
  /tmp/reliefswarm-musi-weather.json
cmp data/weather/musi_hourly.json /tmp/reliefswarm-musi-weather.json
```

Weather data by [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The normalization adds metadata and changes field names. Display the provider credit and licence link alongside weather data. [Source documentation](https://open-meteo.com/en/docs)
