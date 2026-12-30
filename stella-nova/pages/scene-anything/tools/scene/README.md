# Scene source for the SceneAnything page

These scripts made every picture in `../../img/` and the records in `../../lod-data.js`.
They are the record of how the numbers came to be, not a polished tool. Run them in one work directory.

Input: `clip.webm` is the 1080p file of "Saint Petersburg Winter Palace Embankment facade en 2018.ogv"
by Pierre André (Wikimedia Commons, CC BY-SA 4.0). Extract it at 5 frames per second to `fr/f001.jpg` and so on.

| Script | Work |
| --- | --- |
| `cam2.py` | camera of frame 34 from measured facade bays (`cam.json`) |
| `ba.py` | joint solve of 31 cameras from tracked wall points (`cams.json`, kept here) |
| `sweep.py` | helpers: pixel to plane, point to pixel |
| `build.py` | the Blender generators; `LOD=mass` gives the measured blocks, `LOD=one` one generic generator per building |
| `rend.py` | render jobs: `seq mass one clay edit novel id`, with `Blender -b -P rend.py -- JOB` |
| `meas2.py` | element records from the id passes (`elements.json`) |
| `sam2.py` | SAM 2.1 masks on the footage and their overlap with our silhouettes (`iou.json`) |
| `figs.py` | tracks, camera plan, masks, meshes, measured facade |
| `assets.py` | WebP files, `lod-data.js`, the home thumbnail |

The images contain or derive from the footage, so they are under CC BY-SA 4.0.
