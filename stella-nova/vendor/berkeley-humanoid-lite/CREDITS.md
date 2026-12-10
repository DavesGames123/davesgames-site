# Berkeley Humanoid Lite files for pages/bhl-playground and pages/bhl-explained

Berkeley Humanoid Lite is an open-source 3D-printed humanoid robot by
Yufeng Chi, Qiayuan Liao, Junfeng Long, Xiaoyu Huang, Sophia Shao,
Borivoje Nikolic, Zhongyu Li and Koushil Sreenath (UC Berkeley, Hybrid
Robotics). Project page: https://lite.berkeley-humanoid.org.
Paper: arXiv:2504.17249, RSS 2025.

## Sources and licences

| Source | URL | Commit | Licence (from the repository) |
|---|---|---|---|
| Berkeley-Humanoid-Lite | https://github.com/HybridRobotics/Berkeley-Humanoid-Lite | 984741a3623c93b0583ccfdc479f1f8b1c4d900e (2026-03-10) | Code: MIT, `LICENCE-MIT` here, "Copyright (c) 2025, The Berkeley Humanoid Lite Project Developers". The README says: "Other assets are under Creative Commons Attribution-ShareAlike 4.0 International." |
| Berkeley-Humanoid-Lite-Assets | https://github.com/HybridRobotics/Berkeley-Humanoid-Lite-Assets | fc90fedd008b1e56a22e3c5221548d6b24f49707 (2025-09-07) | CC BY-SA 4.0, `LICENCE-CC-BY-SA-4.0` here (byte copy of the repository LICENCE). |

The policy checkpoints (`checkpoints/*.onnx`) and their configs are in the
MIT repository, but they are not code. We treat them, and the JSON we made
from them, as CC BY-SA 4.0 as well, so that one licence covers every robot
file in this folder. The paper itself is under the arXiv non-exclusive
licence: the pages quote facts and numbers from it and show none of its
figures or text.

## What is here

Unchanged upstream files (byte copies):

    LICENCE-MIT                       Berkeley-Humanoid-Lite/LICENCE
    LICENCE-CC-BY-SA-4.0              Berkeley-Humanoid-Lite-Assets/LICENCE
    mjcf/berkeley_humanoid_lite.xml   22-joint robot (Assets, data/robots/berkeley_humanoid/berkeley_humanoid_lite/mjcf)
    mjcf/berkeley_humanoid_lite_biped.xml   12-joint biped
    mjcf/bhl_scene.xml, mjcf/bhl_biped_scene.xml   upstream scenes
    configs/policy_humanoid.yaml, configs/policy_biped_50hz.yaml   deploy configs (main repo configs/)

Derived files (made by tools/bhl/convert.py). These are adaptations of
CC BY-SA 4.0 material and are released under CC BY-SA 4.0:

    derived/visual.bin               the 26 STL visual meshes, welded on a 0.5 mm grid and
                                     decimated (618 854 -> 149 666 triangles)
    derived/policy_humanoid.json     MLP weights of checkpoints/policy_humanoid.onnx as
                                     base64 float32, the config values, 24 onnxruntime
                                     reference outputs and a Python MuJoCo reference rollout
    derived/policy_biped_50hz.json   the same for checkpoints/policy_biped_50hz.onnx

Changes we made: mesh simplification, the policy file format, and nothing
else. The meshes are visual only: the MJCF gives every body an explicit
inertial and collides through primitives, and convert.py shows that the
rollout is the same with the full and the decimated meshes.

Not shipped: the full 41 MB meshes, the USD files, the other four
checkpoints, and anything from Berkeley-Humanoid-Lite-Lowlevel (that
repository states no licence).
