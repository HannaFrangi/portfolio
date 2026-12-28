"""The robot that lives on the planet: a rounded 1970s toy with a glass face.

Built in parts that three.js moves (body, head, arms, legs), each about its own joint. Units
match the old hand-coded robot: it stands on z = 0 and is about 3 tall.
"""

import math

from kit import ball, box, cylinder, lathe, rounded_slab, star, torus

FRONT = (math.pi / 2, 0, 0)


def parts():
    p = {}

    # ---- body: a soft egg-box, wider at the hips
    p["body"] = {
        "at": (0, 0, 0),
        "solid": [
            rounded_slab(1.2, 0.86, 1.06, 0.34, "cream", loc=(0, 0, 0.78), bevel=0.2, corner=12, segments=6),
            rounded_slab(1.23, 0.89, 0.11, 0.35, "accent", loc=(0, 0, 0.99), bevel=0.04, corner=12),
            # chest panel
            rounded_slab(0.66, 0.42, 0.07, 0.1, "moss", loc=(0, -0.4, 1.43), rot=FRONT, bevel=0.025, corner=8),
            star(0.125, "yellow", loc=(-0.15, -0.455, 1.43), depth=0.05),
            cylinder(0.05, 0.05, "cream", loc=(0.1, -0.455, 1.49), rot=FRONT, verts=20, bevel=0.012),
            cylinder(0.05, 0.05, "accent", loc=(0.23, -0.455, 1.49), rot=FRONT, verts=20, bevel=0.012),
            box((0.2, 0.04, 0.05), "cream", loc=(0.165, -0.47, 1.36), bevel=0.018),
            # neck and hips
            cylinder(0.2, 0.16, "steel", loc=(0, 0, 1.8), verts=28, bevel=0.03),
            cylinder(0.34, 0.12, "steel", loc=(0, 0, 0.7), verts=32, bevel=0.03),
            # shoulders
            ball(0.155, "steel", loc=(-0.62, 0, 1.58), detail=3),
            ball(0.155, "steel", loc=(0.62, 0, 1.58), detail=3),
            # little backpack
            rounded_slab(0.6, 0.6, 0.2, 0.12, "moss", loc=(0, 0.58, 1.36), rot=FRONT, bevel=0.05, corner=8),
        ],
    }

    # ---- head: turns about the neck
    ear = lambda x: [
        cylinder(0.17, 0.1, "accent", loc=(x, 0, 0.37), rot=(0, math.copysign(math.pi / 2, x), 0), verts=28, bevel=0.035),
        cylinder(0.09, 0.14, "cream", loc=(x, 0, 0.37), rot=(0, math.copysign(math.pi / 2, x), 0), verts=24, bevel=0.025),
    ]
    p["head"] = {
        "at": (0, 0, 1.92),
        "solid": [
            rounded_slab(1.16, 0.88, 0.78, 0.36, "cream", loc=(0, 0, 0), bevel=0.24, corner=12, segments=7),
            rounded_slab(0.94, 0.56, 0.09, 0.22, "moss", loc=(0, -0.375, 0.39), rot=FRONT, bevel=0.03, corner=10),
            *ear(-0.55),
            *ear(0.55),
            cylinder(0.075, 0.07, "accent", loc=(0, 0, 0.76), verts=24, bevel=0.02),
            cylinder(0.022, 0.26, "steel", loc=(0, 0, 0.8), verts=12, bevel=0),
        ],
        "glass": [rounded_slab(0.84, 0.46, 0.09, 0.18, "glass", loc=(0, -0.393, 0.39), rot=FRONT, bevel=0.035, corner=10, segments=4)],
        "bulb": [ball(0.085, "bulb", loc=(0, 0, 1.12), detail=3)],
    }

    # ---- arms hang from the shoulder: segmented hose, cuff, mitten
    def arm(side):
        hose = [torus(0.088, 0.05, "moss", loc=(0, 0, -0.1 - i * 0.075), major=24, minor=10) for i in range(6)]
        thumb = side
        return [
            cylinder(0.075, 0.5, "olive", loc=(0, 0, -0.56), verts=16, bevel=0),
            *hose,
            cylinder(0.15, 0.13, "cream", loc=(0, 0, -0.68), top=0.125, verts=28, bevel=0.03),
            ball(0.15, "accent", loc=(0, 0, -0.79), scale=(0.9, 1, 1.1), detail=3),
            ball(0.062, "accent", loc=(thumb * 0.13, -0.05, -0.74), scale=(1.2, 1, 1), detail=2),
        ]

    p["arm_l"] = {"at": (-0.74, 0, 1.6), "solid": arm(1)}
    p["arm_r"] = {"at": (0.74, 0, 1.6), "solid": arm(-1)}

    # ---- legs swing from the hip: piston and big boot
    def leg():
        return [
            cylinder(0.095, 0.42, "steel", loc=(0, 0, -0.46), verts=20, bevel=0),
            torus(0.105, 0.035, "olive", loc=(0, 0, -0.2), major=24, minor=8),
            rounded_slab(0.42, 0.6, 0.25, 0.18, "moss", loc=(0, -0.07, -0.68), bevel=0.1, corner=10, segments=5),
            rounded_slab(0.45, 0.64, 0.07, 0.2, "accent", loc=(0, -0.07, -0.72), bevel=0.025, corner=10),
        ]

    p["leg_l"] = {"at": (-0.27, 0, 0.72), "solid": leg()}
    p["leg_r"] = {"at": (0.27, 0, 0.72), "solid": leg()}
    return p


__all__ = ["parts", "lathe"]
