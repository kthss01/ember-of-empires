// 규칙은 1초에 20번 사람을 옮기고 화면은 그보다 자주 그린다. 화면에 보이는 자리가 그 사이를 고르게 잇게 한다.
// 규칙의 자리를 그대로 쫓으면 규칙이 한 번 돌 때마다 확 다가갔다가 느려져서, 달리는 몸이 1초에 20번 잘게 끊긴다.
// 그래서 마지막 규칙 계산에서 읽은 빠르기로, 그 뒤 흐른 시간만큼 앞을 내다본 자리를 쫓는다.

/** 화면에 보이는 자리. tx부터는 이 파일이 쓰는 값이다: 마지막으로 본 규칙의 자리와 시각, 거기서 읽은 빠르기(m/s). */
export interface Followed { x: number; z: number; tx?: number; tz?: number; tt?: number; vx?: number; vz?: number }

/** 이보다 멀리 옮겨졌으면 쫓지 않고 바로 옮긴다(새 판, 되살아남). */
const JUMP = 6;
/**
 * 쫓는 빠르기(1/초)와 내다보는 시간의 한도(초). 걸음(heroMotion.ts)도 이 값으로 조금 뒤에 몸이 있을 자리를 헤아리므로 여기서만 바꾼다.
 * 한결같이 갈 때 보이는 자리는 쫓는 자리보다 1/FOLLOW초만큼 뒤에 있다. 내다보는 시간이 그보다 짧아야 멈출 때 멈춘 자리를 지나치지 않는다.
 */
export const FOLLOW = 16, LEAD = 0.075;

/**
 * 보이는 자리 s를 규칙의 자리 (x, z)로 한 프레임만큼 옮긴다.
 * time은 규칙의 시각, ahead는 마지막 규칙 계산 뒤로 흐른 초, dt는 이 프레임의 길이다.
 */
export function follow(s: Followed, x: number, z: number, time: number, ahead: number, dt: number): void {
  if (s.tt === undefined || s.tx === undefined || s.tz === undefined) { s.tx = x; s.tz = z; s.tt = time; s.vx = s.vz = 0; }
  else if (time !== s.tt) {
    const span = time - s.tt, far = Math.hypot(x - s.tx, z - s.tz);
    // 시각이 거꾸로 갔거나(새 판) 오래 건너뛰었거나 멀리 옮겨졌으면 빠르기를 읽지 않는다.
    if (span > 0 && span < 0.5 && far <= JUMP) { s.vx = (x - s.tx) / span; s.vz = (z - s.tz) / span; } else s.vx = s.vz = 0;
    s.tx = x; s.tz = z; s.tt = time;
  } else if (x !== s.tx || z !== s.tz) { s.tx = x; s.tz = z; s.vx = s.vz = 0; } // 규칙 계산 사이에 손으로 옮겨졌다
  const lead = Math.min(Math.max(ahead, 0), LEAD), gx = x + (s.vx ?? 0) * lead, gz = z + (s.vz ?? 0) * lead;
  if (Math.hypot(gx - s.x, gz - s.z) > JUMP) { s.x = gx; s.z = gz; return; }
  const k = 1 - Math.exp(-dt * FOLLOW);
  s.x += (gx - s.x) * k; s.z += (gz - s.z) * k;
}
