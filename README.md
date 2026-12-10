# UoS campus navigator

A phone web page that finds buildings on the University of Sharjah's Main, Fine Arts and Medical campuses and gives walking routes. Unofficial, not made by the University.

- `data/places.csv` holds every code and name. Change it in the app by adding `#edit` to the address, or edit the file here.
- `#C9` opens a building, `#from-B1` starts a route there.
- `#record` records a walk (voice, position, compass, steps, markers, photos) on the phone and saves it as one zip. Never commit those files here, this repository is public.
- GitHub Pages serves this branch as it is. There is no build step.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the [ODbL](https://opendatacommons.org/licenses/odbl/). The map files in `data/` are made from it. [Leaflet](https://leafletjs.com) is BSD-2-Clause.
