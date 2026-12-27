/**
 * Side-view poses, figure faces +x.
 * t  – torso angle: 0 upright, +90 head towards +x, -90 head towards -x.
 * limbs – absolute segment angles: 0 down, 90 towards +x, 180 up, -90 towards -x.
 * an/af – near/far arm [upper, fore]; ln/lf – near/far leg [thigh, shin].
 */
export type Angle2 = readonly [number, number];

export interface Pose {
  readonly t: number;
  readonly an: Angle2;
  readonly af: Angle2;
  readonly ln: Angle2;
  readonly lf: Angle2;
}

const pose = (t: number, an: Angle2, af: Angle2, ln: Angle2, lf: Angle2): Pose => ({ t, an, af, ln, lf });

export const POSES = {
  stand: pose(0, [0, 0], [0, 0], [0, 0], [0, 0]),
  arms_fwd: pose(0, [90, 90], [90, 90], [0, 0], [0, 0]),
  arms_up: pose(0, [178, 180], [178, 180], [0, 0], [0, 0]),
  arms_diag: pose(0, [135, 135], [135, 135], [0, 0], [0, 0]),
  march_a: pose(0, [-30, -10], [30, 80], [70, 0], [0, 0]),
  march_b: pose(0, [30, 80], [-30, -10], [0, 0], [70, 0]),
  walk_a: pose(5, [-25, -15], [25, 40], [25, 5], [-20, -30]),
  walk_b: pose(5, [25, 40], [-25, -15], [-20, -30], [25, 5]),
  steps_wide: pose(0, [12, 12], [-12, -12], [12, 12], [-12, -12]),
  steps_narrow: pose(0, [3, 3], [-3, -3], [3, 3], [-3, -3]),
  squat_shallow: pose(25, [80, 85], [80, 85], [55, -25], [55, -25]),
  chair_sit: pose(20, [60, 80], [60, 80], [90, 0], [90, 0]),
  chair_sit_hands: pose(35, [15, 20], [15, 20], [90, 0], [90, 0]),
  chair_up_hands: pose(10, [8, 12], [8, 12], [4, 0], [4, 0]),
  split_up: pose(0, [0, 0], [0, 0], [25, -5], [-25, -40]),
  split_down: pose(3, [0, 0], [0, 0], [80, 0], [-12, -88]),
  wall_lean: pose(22, [88, 88], [88, 88], [-22, -22], [-22, -22]),
  wall_lean_bent: pose(35, [40, 140], [40, 140], [-35, -35], [-35, -35]),
  wall_plank: pose(25, [70, 160], [70, 160], [-25, -25], [-25, -25]),
  wall_plank_b: pose(27, [72, 160], [72, 160], [-27, -27], [-27, -27]),
  incline_up: pose(60, [5, 5], [5, 5], [-60, -60], [-60, -60]),
  incline_down: pose(72, [-55, 30], [-55, 30], [-72, -72], [-72, -72]),
  knee_push_up: pose(53, [0, 0], [0, 0], [-53, -90], [-53, -90]),
  knee_push_down: pose(70, [-65, 40], [-65, 40], [-70, -90], [-70, -90]),
  push_up: pose(65, [0, 0], [0, 0], [-65, -65], [-65, -65]),
  push_down: pose(76, [-70, 30], [-70, 30], [-76, -76], [-76, -76]),
  scap_a: pose(0, [45, 95], [45, 95], [0, 0], [0, 0]),
  scap_b: pose(0, [15, 95], [15, 95], [0, 0], [0, 0]),
  prone_flat: pose(90, [90, 90], [90, 90], [-90, -90], [-90, -90]),
  prone_y: pose(84, [100, 100], [100, 100], [-90, -90], [-90, -90]),
  hinge_down: pose(65, [0, 0], [0, 0], [8, -5], [8, -5]),
  hinge_deep: pose(72, [0, 0], [0, 0], [12, -6], [12, -6]),
  single_hinge_down: pose(75, [80, 80], [80, 80], [5, 0], [-75, -75]),
  single_hinge_up: pose(5, [80, 80], [80, 80], [0, 0], [-8, -8]),
  bridge_down: pose(-90, [90, 90], [90, 90], [150, 10], [150, 10]),
  bridge_up: pose(-110, [90, 90], [90, 90], [110, -35], [110, -35]),
  dead_bug_a: pose(-90, [180, 180], [180, 180], [180, 90], [180, 90]),
  dead_bug_b: pose(-90, [-95, -95], [180, 180], [95, 95], [180, 90]),
  bird_a: pose(74, [0, 0], [0, 0], [0, -90], [0, -90]),
  bird_b: pose(74, [95, 95], [0, 0], [0, -90], [-95, -95]),
  hang: pose(0, [180, 180], [180, 180], [0, 0], [0, 0]),
  hang_knees: pose(0, [180, 180], [180, 180], [0, -60], [0, -60]),
  pull_top: pose(0, [120, 200], [120, 200], [0, 0], [0, 0]),
  pull_top_knees: pose(0, [120, 200], [120, 200], [0, -60], [0, -60]),
  goblet_up: pose(0, [25, 170], [25, 170], [0, 0], [0, 0]),
  goblet_down: pose(30, [50, 175], [50, 175], [85, -30], [85, -30]),
  goblet_box: pose(25, [45, 172], [45, 172], [90, 0], [90, 0]),
  floor_press_down: pose(-90, [90, 180], [90, 180], [150, 10], [150, 10]),
  floor_press_up: pose(-90, [180, 180], [180, 180], [150, 10], [150, 10]),
  bench_press_down: pose(-90, [60, 180], [60, 180], [60, 0], [60, 0]),
  bench_press_up: pose(-90, [180, 180], [180, 180], [60, 0], [60, 0]),
  row_hang: pose(80, [0, 0], [10, 10], [10, 0], [-10, -5]),
  row_pull: pose(80, [-150, 0], [10, 10], [10, 0], [-10, -5]),
  kb_down: pose(45, [0, 0], [0, 0], [45, -15], [45, -15]),
  press_seated_down: pose(0, [30, 180], [30, 180], [90, 0], [90, 0]),
  press_seated_up: pose(0, [175, 180], [175, 180], [90, 0], [90, 0]),
  bb_squat_up: pose(5, [-40, 170], [-40, 170], [0, 0], [0, 0]),
  bb_squat_down: pose(35, [-20, 170], [-20, 170], [85, -30], [85, -30]),
  leg_press_in: pose(-45, [60, 60], [60, 60], [140, 100], [140, 100]),
  leg_press_out: pose(-45, [60, 60], [60, 60], [112, 110], [112, 110]),
  chest_in: pose(0, [-30, 90], [-30, 90], [90, 0], [90, 0]),
  chest_out: pose(0, [90, 90], [90, 90], [90, 0], [90, 0]),
  incline_in: pose(-20, [-10, 120], [-10, 120], [90, 0], [90, 0]),
  incline_out: pose(-20, [125, 125], [125, 125], [90, 0], [90, 0]),
  row_seated_out: pose(5, [90, 90], [90, 90], [85, 95], [85, 95]),
  row_seated_in: pose(-5, [-45, 90], [-45, 90], [85, 95], [85, 95]),
  pulldown_up: pose(-10, [170, 175], [170, 175], [90, 0], [90, 0]),
  pulldown_down: pose(-15, [-20, 170], [-20, 170], [90, 0], [90, 0]),
  leg_curl_out: pose(-10, [30, 30], [30, 30], [90, 90], [90, 90]),
  leg_curl_in: pose(-10, [30, 30], [30, 30], [90, 5], [90, 5]),
  leg_ext_in: pose(0, [20, 20], [20, 20], [90, 0], [90, 0]),
  leg_ext_out: pose(0, [20, 20], [20, 20], [90, 85], [90, 85]),
  pallof_in: pose(0, [30, 120], [30, 120], [3, 3], [-3, -3]),
  pallof_out: pose(0, [90, 90], [90, 90], [3, 3], [-3, -3]),
  face_out: pose(0, [110, 110], [110, 110], [5, 5], [-5, -5]),
  face_in: pose(0, [-95, 170], [-95, 170], [5, 5], [-5, -5]),
  through_down: pose(60, [-10, -10], [-10, -10], [8, -5], [8, -5]),
  through_up: pose(0, [15, 15], [15, 15], [0, 0], [0, 0]),
  bike_a: pose(25, [60, 70], [60, 70], [75, 10], [40, -25]),
  bike_b: pose(25, [60, 70], [60, 70], [40, -25], [75, 10]),
  ellip_a: pose(5, [60, 120], [30, 150], [15, 0], [-15, -10]),
  ellip_b: pose(5, [30, 150], [60, 120], [-15, -10], [15, 0]),
  breathe_in: pose(0, [25, 150], [25, 150], [0, 0], [0, 0]),
  calf_stretch: pose(15, [85, 85], [85, 85], [20, 0], [-30, -30]),
  carry_a: pose(0, [2, 2], [2, 2], [20, 0], [-20, -20]),
  carry_b: pose(0, [2, 2], [2, 2], [-20, -20], [20, 0]),
  row_stand_out: pose(5, [90, 90], [90, 90], [10, -5], [10, -5]),
  row_stand_in: pose(0, [-45, 90], [-45, 90], [10, -5], [10, -5]),
  press_stand_in: pose(0, [-30, 90], [-30, 90], [15, 0], [-15, -15]),
  press_stand_out: pose(5, [90, 90], [90, 90], [15, 0], [-15, -15]),
} satisfies Record<string, Pose>;

export type PoseId = keyof typeof POSES;

export function getPose(id: string): Pose | undefined {
  return (POSES as Record<string, Pose>)[id];
}
