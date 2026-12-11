# UoS campus navigator

A phone web page that finds buildings on the University of Sharjah's Main, Fine Arts and Medical campuses and gives walking routes. Unofficial, not made by the University.

- `data/places.csv` holds every code and name. Change it in the app by adding `#edit` to the address, or edit the file here.
- `#C9` opens a building, `#from-B1` starts a route there.
- `#record` records a walk (voice, position, compass, steps, markers, photos) on the phone and saves it all as one zip, with the video inside if it was switched on. Never commit those files here, this repository is public.
- `#A3-108` opens a room. The first digit of a room number is its floor.
- `#demo` shows the indoor guide with made-up rooms.
- `#A3:wc` opens a place inside a building by its spot id.
- The `services` column in `data/places.csv`, and `services` on a spot, hold useful things such as `toilet-m`, `toilet-f`, `toilet-a`, `prayer-m`, `prayer-f`, `punch`, `food`, `water`, `atm`, `print`, `info` and `firstaid`. Separate them with `;` in the CSV. Use the column when only the building is known, and the spot when the exact place is known. `SERVICE` in `core.js` is the full list.
- The `through` column says if people can walk through a building to the other side: `yes`, `no`, or empty for not checked. Empty ones show up only as the "Shortcuts and shade" option, with a warning. The same question is on the edit form.
- `data/cuts.json` holds the possible ways through buildings and under car park shades. Most of its doors are guesses from the map. Buildings with an indoor map use their own corridors instead.
- `lang.js` holds the Arabic for every phrase in the app. Arabic building names are in the `name_ar` column, and spots inside can have `name_ar`, `note_ar` and `short_ar`. Without them the English shows.
- Vercel and GitHub Pages both serve this branch as it is. There is no build step.

## Inside a building

Each building with an indoor guide has `data/indoor/<code>.json`, and its name is listed in `data/indoor/index.json`. "Edit the inside" on a building's panel writes both, with the photos. Links to a building or a room need no other change.

```json
{ "building": "A3", "updated": "2026-12-10",
  "spots": {
    "s1": { "floor": "G", "kind": "entrance", "name": "the east entrance", "at": [55.4747, 25.2837] },
    "s2": { "floor": "G", "kind": "stairs", "at": [55.4745, 25.2835], "face": "s1", "photos": [{ "src": "a3-x.jpg", "to": "s1" }] },
    "s3": { "floor": "1", "kind": "stairs", "at": [55.4745, 25.2835] },
    "s4": { "floor": "1", "kind": "turn", "rooms": "101-110, 115", "note": "Go through the glass doors.", "at": [55.4743, 25.2836] } },
  "links": [["s1", "s2"], ["s2", "s3"], ["s3", "s4"]] }
```

- `kind` is entrance, stairs, lift, room, turn or other. A link between two floors is a staircase or a lift.
- `rooms` takes single rooms and ranges. `note` is a tip shown to people at that spot. `closed: true` sends people another way.
- `short` is a shorter label for the plan. `about`, next to `building`, says what part of the building is mapped.
- `face` is the spot you look towards when you step out, so the first turn can say left or right.
- A photo with `to` is the view towards that spot and gets an arrow. A photo without it shows the place itself.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the [ODbL](https://opendatacommons.org/licenses/odbl/). The map files in `data/` are made from it. [Leaflet](https://leafletjs.com) is BSD-2-Clause.
