export const START_DELAY = 300;
export const COUNTDOWN = 7000;
export const RESULT_DELAY = 800;
export const ZONES = { perfect: 10, good: 25, normal: 40 };

export function markerPosition(time: number) {
  if (time < START_DELAY) return 0;
  const phase = Math.min(time - START_DELAY, COUNTDOWN) * Math.PI / 1150;
  return 50 + 50 * Math.sin(phase);
}

export function gradeAt(time: number, target: number, scale: number) {
  const d = Math.abs(markerPosition(time) - target) / scale;
  return d <= ZONES.perfect ? 2 : d <= ZONES.good ? 1 : d <= ZONES.normal ? 0 : -1;
}

export function timingMessage(grade: number, defending: boolean) {
  const messages = defending
    ? ['FUMBLE! Hit + No AC!', 'CONFUSED! Hit!', 'DODGE!', 'PARRY! Reflect 1d5!']
    : ['BAD... Disadvantage', 'OK', 'GOOD! +Advantage', 'PERFECT! +Advantage +Bonus'];
  return messages[grade + 1] as string;
}
