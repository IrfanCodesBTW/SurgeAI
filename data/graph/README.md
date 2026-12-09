# Musi River study graph

Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The GraphML and GeoJSON in this directory are derived from that database. Display the attribution on every rendered map, including offline playback.

The [VK public Overpass endpoint](https://maps.vk.com/osm/tools/overpass/api/interpreter) served the bounded drive-network snapshot. Acquisition used a single successful read query for the study box. The manifest records source time, artifact and snapshot hashes, and the exact graph and rendering files. The requested bounding box is west 78.42, south 17.33, east 78.52, north 17.42. To keep the offline map compact, the central Musi corridor includes local roads and the outlying box retains arterial and connector roads.

No public raster tiles are bundled. `roads.geojson` contains a line for each exact directed edge key in the distributed GraphML. Graph edge length comes from the mapped coordinates, and timings use assumed speeds by road class. The route check follows one-way directions and excludes the four selected bridge edges. Turn restrictions, vehicle clearance, live traffic, and road safety fall outside the fixture's scope.

## Rebuild from a local snapshot

The original successful Overpass request selected public driving road classes and their referenced nodes. To rebuild against an equivalent snapshot, use a read-only Overpass provider that permits the study's use, save its JSON result locally, and record its actual endpoint. The original query was:

```overpass
[out:json][timeout:35];
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]
   ["area"!="yes"]["access"!~"^(no|private)$"](17.33,78.42,17.42,78.52);
(._;>;);
out body;
```

From the project root run the generator with NetworkX 3.7. A newer snapshot may require selecting new node IDs or bridge way IDs. Keep the original pinned artifacts unless intentionally refreshing the demo fixture.

```sh
python backend/app/tools/study_graph.py /path/to/overpass.json \
  --source-url https://maps.vk.com/osm/tools/overpass/api/interpreter \
  --bridge-way 27955565 --bridge-way 310459317 \
  --bridge-way 310459325 --bridge-way 310459328 \
  --supplier-node 2854765718 --approach-node 11563364101 --camp-node 4254130609
```

The generator takes a local file. It performs no network requests. The listed IDs bind the demo to Salar Jung Pul. The blocked roads and camp, supplier, and vehicle locations are fixture choices for the simulation.
