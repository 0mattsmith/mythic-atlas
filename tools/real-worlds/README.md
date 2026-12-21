# Real-world map data builder

Builds `js/real/<id>.js` (one file per country map) from free geodata. Run in Python 3 with
`pip install shapely numpy pillow pyshp pyproj scipy`.

Inputs (not stored in the repo):
- Natural Earth 1:10m GeoJSON (public domain) from github.com/nvkelso/natural-earth-vector into `~/ne/`:
  admin_0_countries, admin_1_states_provinces, land, minor_islands, lakes, lakes_europe, rivers_lake_centerlines,
  rivers_europe, rivers_australia, geography_regions_polys, geography_marine_polys, populated_places_simple.
- Historic County Borders Project, UK Definition A, WGS84 simplified shapefile (county-borders.co.uk) into `~/hct/a/`.
- Terrain tiles (Terrarium PNG, AWS Open Data "elevation-tiles-prod") are downloaded and cached in `~/tiles/` by `dem.py`.

Map recipes (bounds, projection, terrain thresholds, subdivision schemes) are in `configs.py`.
Run `python3 run.py ireland britain ...`; set OUT in run.py to the app's `js/real` folder.
