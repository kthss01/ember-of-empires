import type * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import { lookEra, type LookEra } from '../sim/era';
import type { BuildingType, Era, FactionId } from '../sim/types';
import { READY } from './builds';
import { anvil, around, awning, banner, barrel, bays, bench, clamp, crate, DARK, door, drape, dummy, fenceWall, fire, guardH, IRON, laundry, LOG, logs, lookout, MAN, NIGHT, pad, place, PLANK, ramp, ROCK, ROPE, sack, shade, SOIL, spears, stack, steps, trough, wheel } from './builds/common';
import { monument } from './builds/monuments';
import { observatory } from './builds/observatories';
import { oldBuilding } from './builds/old/layouts';
import { sizeOf } from './builds/sizes';
import type { Site } from './builds/types';
import { greatModel, hasExtra, isGreat, rocketModel, turningModel } from './builds/wonders';
import { GLOW, Kit } from './kit';
import { LANDMARKS } from './landmarks';

// 건물 모델. 한 건물의 모습은 네 가지로 정해진다.
//  - 크기: 밑변 w × d와 꼭대기 높이 h. builds/sizes.ts에서만 읽는다. 밑변은 시대와 등급이 올라도 그대로이고 높이만 자란다.
//  - 문명: 벽, 지붕, 기둥, 단의 생김새. builds/ 아래에 문명마다 파일 하나가 있다.
//  - 시대: 재료와 양식. 첫불은 풀과 흙과 통나무, 돌터는 돌과 기와(또는 회칠), 큰길은 다듬은 돌과 색을 쓴 장식.
//  - 등급: 높이가 10%쯤씩 자라고 곁들이가 는다.
// 치수는 사람 키 1.8m에 맞춘다(문 2.4 × 1.4, 한 층 3m쯤). 부딪히는 자리는 밑변과 같고, 처마만 높이 3m 위에서 밑변 밖으로 0.6m까지 나간다.
// 부품은 짓는 단계(Kit.stage)를 스스로 정하고, build()가 세워지는 차례(steps)를 함께 돌려준다. 앞은 z+
// 건물마다 멀리서 알아보는 움직임이 하나씩 있다(기준: 살림 세션의 building-looks): 살림집의 빨래와 밤의 창, 벼림터의 짙은 연기와 붉은 화로, 봉화대의 불.
// 연기와 김이 나는 자리는 Kit.spot으로, 천은 Kit.cloth로 알린다. 다 지은 건물에서만 buildings.ts가 켠다(life.ts).

function house(c: Site): void {
  const { k, s, civ, era, level, cloth, w: W, d: D, h: H } = c, y0 = pad(c);
  const front = clamp(D * 0.22, 0.85, 1.5), bw = W - 0.7, bd = D - 0.35 - front, bz = (0.35 - front) / 2, wide = bw > 5, dx = wide ? -bw * 0.2 : 0;
  let y = y0;
  if (era === 2) { k.at(0, 0, bz, 0, () => { y = civ.podium(c, bw + 0.3, bd + 0.3, 0.4, y0); }); steps(c, 2, 0.4, s.pave, dx, y0, bz + bd / 2 + 0.15); }
  const b = place(c, 0, bz, bw, bd, y, H, { door: [dx, MAN.doorW, MAN.door], room: 0.35 }), fz = bz + b.face, sl = b.slope ?? 0; // sl: 벽이 안으로 기운 만큼 차양과 천을 벽까지 물린다
  if (level > 1) awning(c, dx, y, fz + 0.03 - sl * 2.95, 2.4, Math.min(1.15, front - 0.2) + sl * 2.95, 2.95, cloth); // 2등급부터: 문 위 차양
  if (level > 2 && era > 0) for (const q of wide ? [-1, 1] : [1]) drape(c, q * (bw / 2 - 0.55 - sl * (b.wall - y)), b.wall - 2.7, fz + 0.02 - sl * (b.wall - 2.7 - y), 0.8, 1.7); // 3등급: 위층 모서리에 드리운 천
  if (era === 0) { const fx = wide ? -bw * 0.36 : bw * 0.3; k.stage(3, 3).drum(0.36, 0.44, 0.2, 8, ROCK, fx, y0, D / 2 - 0.58, false); k.flame(fx, y0 + 0.05, D / 2 - 0.58, 0.7).spot('thin', fx, y0 + 0.8, D / 2 - 0.58, 0.4); } // 마당의 불
  else bench(k.stage(3, 3), wide ? -bw / 2 + 0.75 : bw * 0.3, y0, fz + 0.32, wide ? 1.1 : 0.8); // 문 옆 벽에 붙인 걸상
  if (wide) civ.clutter(c, bw * 0.2, D / 2 - 0.55, y0, 1 + level);
  // 마당의 빨랫줄: 문을 비켜 앞벽과 나란히 넌다. 살림집을 멀리서 알아보는 표시다.
  const l0 = wide ? dx + MAN.doorW / 2 + 0.75 : -bw / 2 + 0.25, l1 = wide ? bw / 2 - 0.25 : -MAN.doorW / 2 - 0.4;
  if (l1 - l0 > 1.2) laundry(c, (l0 + l1) / 2, y0, D / 2 - 0.3, l1 - l0);
}

function storehouse(c: Site): void {
  const { k, s, civ, era, level, w: W, d: D, h: H } = c, y0 = pad(c);
  const front = clamp(D * 0.3, 0.8, 2.2), bw = W - 0.8, bd = D - 0.4 - front, bz = (0.4 - front) / 2, ph = clamp(H * 0.07, 0.3, 0.55), wide = bw > 5; // 자재를 쌓아 둘 앞마당을 넉넉히 둔다
  const dw = clamp(bw * 0.4, MAN.doorW, 2.6), dh = clamp(H * 0.4, MAN.door, 2.9);
  let y = y0;
  k.at(0, 0, bz, 0, () => { y = civ.podium(c, bw + 0.3, bd + 0.3, ph, y0); });
  const loft = level > 2 ? 0.8 : 0, b = place(c, 0, bz, bw, bd, y, H - loft, { door: [0, dw, dh], windows: [1, 3], sill: 1.9, bay: 2.6, turn: era > 0, room: 0.4 }), fz = bz + b.face;
  ramp(k.stage(0), dw + 0.5, ph, Math.min(front - 0.22, ph * 3), s.pave, 0, y0, fz + 0.15); // 짐수레가 닿는 비탈
  if (level > 1) { // 2등급부터: 박공에서 내민 도르래 들보
    const by = Math.min(b.top - 0.5, b.wall + 0.3);
    k.stage(3, 2).beam([0, by, fz - 0.5], [0, by, fz + Math.min(1, front - 0.2)], 0.18, s.frame).beam([0, by - 0.1, fz + front * 0.5], [0, y + dh + 0.5, fz + front * 0.5], 0.05, ROPE);
    sack(k, 0, y + dh + 0.1, fz + front * 0.5, 1.1);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.stage(1).frustum(0.6, 0.8, (b.wall - y) * 0.6, 0.3, 0.5, s.base, q * (bw / 2 + 0.06), y0, bz + v * bd * 0.28); // 옆벽을 받치는 부벽
  }
  if (loft) place(c, 0, bz, bw * 0.3, bd * 0.34, b.wall - 0.2, H, { roof: 'small', windows: [], turn: era > 0, room: 2 }); // 3등급: 지붕 위 바람 다락
  // 앞마당의 자재 더미: 곳간을 멀리서 알아보는 표시다. 왼쪽에 통나무와 널, 오른쪽에 돌과 상자, 자루. 등급이 오르면 더 쌓인다. 마당이 좁으면 짐만 작게 놓는다.
  const zf = D / 2 - 0.25, zw = fz + 0.25, lx = (bw / 2 + dw / 2 + 0.45) / 2, lw = bw / 2 - dw / 2 - 0.65;
  k.stage(3, 3);
  if (zf - zw < 1.4 || lw < 1.2) {
    const cs = Math.min(0.75, front - 0.3), pz = D / 2 - 0.14 - cs * 0.68;
    crate(k, bw * 0.34, y0, pz, cs, 0.3); sack(k, -bw * 0.36, y0, pz, cs / 0.75); sack(k, -bw * 0.36 + 0.5 * cs, y0, pz + 0.12, cs, '#c8ab74');
    if (wide) { crate(k, bw * 0.34 + 0.1, y0 + 0.75, pz - 0.05, 0.55, 0.8, '#c69658'); barrel(k, bw * 0.34 - 0.85, y0, pz); civ.clutter(c, -bw * 0.36 + 1.3, pz, y0, 1); }
    return;
  }
  logs(k, -lx, y0, zf - 0.5, Math.min(2, lw + 0.25), 6);
  stack(k, 'stone', lx, y0, zw + 0.3, 3, level > 2 ? 3 : 2);
  crate(k, lx - 0.45, y0, zf - 0.5, 0.75, 0.3); sack(k, lx + 0.32, y0, zf - 0.42, 1.05); sack(k, lx + 0.72, y0, zf - 0.6, 0.95, '#c8ab74');
  if (level > 1) { stack(k, 'plank', -lx, y0, zw + 0.3, 1, 5, Math.PI / 2); crate(k, lx - 0.38, y0 + 0.75, zf - 0.55, 0.55, 0.8, '#c69658'); }
  if (level > 2) { sack(k, -lx, y0 + 0.45, zw + 0.3, 0.9); barrel(k, lx + 0.1, y0, zw + 0.95, 0.85); }
}

function workshop(c: Site): void {
  const { k, s, civ, era, level, w: W, d: D, h: H } = c, y0 = pad(c, shade(c.s.pave, -0.05));
  const front = clamp(D * 0.2, 0.8, 1.6), bw = W * 0.56, bd = D - 0.4 - front, bx = -W / 2 + 0.4 + bw / 2, bz = (0.4 - front) / 2, wide = W > 8;
  const b = place(c, bx, bz, bw, bd, y0, H, { door: [bw * 0.12, MAN.doorW, MAN.door], windows: [0, 2, 3], room: 0.4 });
  // 가마와 굴뚝(오른쪽 뒤). 굴뚝은 건물보다 높이 솟는다.
  const side = W / 2 - 0.4 - (bx + bw / 2), fw = Math.min(2.4, side * 0.8), fx = W / 2 - 0.4 - fw / 2, fz = -D / 2 + 0.45 + fw / 2, fh = clamp(H * 0.3, 1.5, 2.4), tall = H + (era === 0 ? 0.5 : clamp(H * 0.32, 1, 2.6)), cw = clamp(fw * 0.36, 0.42, 0.8);
  if (era === 0) { // 흙을 빚은 가마: 굵고 둥근 몸과 그을린 목
    k.stage(2).drum(fw * 0.4, fw * 0.5, fh, 8, s.wall, fx, y0, fz, false).drum(fw * 0.27, fw * 0.4, fh * 0.6, 8, shade(s.wall, -0.04), fx, y0 + fh, fz, false);
    k.stage(3).drum(fw * 0.2, fw * 0.27, tall - fh * 1.6, 8, shade(s.wall, -0.09), fx, y0 + fh * 1.6, fz, false).drum(fw * 0.24, fw * 0.24, 0.16, 8, DARK, fx, tall - 0.16, fz, false);
    k.spot('thick', fx, tall + 0.1, fz, 0.8);
  } else {
    const hot = civ.hot?.(c) ?? s.trim; // 가마 덮개와 굴뚝 머리의 색
    k.stage(2).frustum(fw, fw, fh, fw * 0.9, fw * 0.9, s.base, fx, y0, fz).box(fw + 0.14, 0.16, fw + 0.14, hot, fx, y0 + fh, fz);
    const ch = tall - fh - 0.16;
    k.stage(3);
    for (let i = 0; i < 3; i++) { // 세 토막으로 가늘어지는 굴뚝. 토막 사이에 띠를 두른다.
      const a = cw * (1 - i * 0.09), b2 = cw * (0.91 - i * 0.09), yy = y0 + fh + 0.16 + (ch * i) / 3;
      k.piece(() => { k.frustum(a, a, ch / 3, b2, b2, i % 2 ? shade(era === 1 ? ROCK : s.frame, 0.04) : era === 1 ? ROCK : s.frame, fx, yy, fz - fw * 0.2); if (i) k.box(a + 0.14, 0.12, a + 0.14, era === 1 ? s.pave : s.base, fx, yy - 0.06, fz - fw * 0.2); });
    }
    k.stage(3, 2).frustum(cw * 0.73, cw * 0.73, 0.3, cw * 0.73 + 0.2, cw * 0.73 + 0.2, hot, fx, tall - 0.3, fz - fw * 0.2);
    k.spot('thick', fx, tall + 0.1, fz - fw * 0.2, clamp(cw / 0.55, 0.8, 1.4));
    if (level > 2) { // 3등급: 둘째 굴뚝
      k.frustum(cw * 0.7, cw * 0.7, ch * 0.74, cw * 0.6, cw * 0.6, s.frame, fx - fw * 0.3, y0 + fh + 0.16, fz + fw * 0.2).glowAs(GLOW.ember, () => k.bead(0.16, '#ff9a2e', fx - fw * 0.3, y0 + fh + 0.2 + ch * 0.74, fz + fw * 0.2, 1, true));
      k.spot('smoke', fx - fw * 0.3, y0 + fh + 0.4 + ch * 0.74, fz + fw * 0.2, 0.7);
    }
  }
  // 화로 아가리: 붉은 빛이 숨 쉬듯 일렁이고 빛무리가 앞마당으로 번진다.
  k.stage(2, 1).glowAs(GLOW.ember, () => k.arch(fx, y0 + 0.2, fz + fw / 2 + (era === 0 ? 0.02 : 0.03), fw * 0.42, fh * 0.5, '#ff8a2e', 0, true)).box(fw * 0.6, 0.2, 0.3, s.base, fx, y0, fz + fw / 2 + 0.1);
  k.spot('ember', fx, y0 + 0.2 + fh * 0.25, fz + fw / 2 + 0.15, clamp(fw * 0.45, 0.6, 1.1));
  // 앞이 트인 일터: 가마 앞에 기둥 둘로 받친 지붕
  const sz = fz + fw / 2 + 0.15, sd = D / 2 - front * 0.35 - sz, sw = side - 0.1, sx = W / 2 - 0.4 - sw / 2;
  if (sd > 1.2) awning(c, sx, y0, sz, sw, sd, Math.min(3.5, b.wall - 0.2), s.roof2, 0, false);
  k.stage(3, 3);
  anvil(k, sx - sw * 0.12, y0, sz + sd * 0.5, 0.3);
  if (wide) { trough(k, sx + sw * 0.22, y0, sz + sd * 0.35, 1.3, Math.PI / 2, s.frame); k.piece(() => { k.box(0.3, 0.7, 0.8, PLANK, bx + bw / 2 + 0.5, y0, D / 2 - 0.7); wheel(k, bx + bw / 2 + 0.5, y0 + 0.85, D / 2 - 0.7, 0.5, ROCK); }); } // 물통과 숫돌
  logs(k, bx - bw * 0.18, y0, D / 2 - (wide ? 0.66 : 0.5), Math.min(2, bw * 0.4), wide ? 5 : 3);
  if (level > 1) k.piece(() => { for (const q of [-0.3, 0, 0.3]) k.box(0.1, 0.9 - Math.abs(q), 0.06, IRON, bx - bw * 0.3 + q, y0 + 1.2, bz + b.face + 0.05); }); // 2등급부터: 벽에 건 연장
  if (wide) civ.clutter(c, bx + bw * 0.3, D / 2 - 0.62, y0, 1);
}

function barracks(c: Site): void {
  const { k, s, civ, era, level, cloth, w: W, d: D, h: H } = c, y0 = pad(c, '#cdb27a', 0.1);
  const bw = W - 0.7, bd = clamp(D * 0.4, 2.3, 4.6), bz = -D / 2 + 0.35 + bd / 2;
  place(c, 0, bz, bw, bd, y0, H, { door: [0, Math.min(1.8, bw * 0.4), MAN.door], room: 0.35, long: true }); // 여럿이 쓰는 긴 집: 첫불에는 문명마다 살림집과 다른 지붕을 얹는다
  // 담을 두른 마당: 왼쪽, 오른쪽, 앞. 앞 가운데로 드나든다. 문명의 울(civ.fence)이 있으면 그것으로 두른다.
  const z0 = bz + bd / 2, t = 0.36, z1 = D / 2 - 0.2 - t / 2, x1 = W / 2 - 0.2 - t / 2, wh = clamp(H * 0.28, 1.4, 2.2), gw = clamp(W * 0.24, MAN.doorW + 0.2, 2.8);
  const col = era === 0 ? [shade(LOG, -0.03), LOG, shade(LOG, 0.04)] : [s.base, s.wall, shade(s.wall, 0.03)], cap = era === 0 ? undefined : s.pave;
  const tur = level > 1 ? 1.2 : 0; // 2등급부터는 앞 모서리에 망대가 서므로 담이 망대 안에서 끝난다(덮개돌이 망대 벽을 뚫고 나오지 않게)
  const yard = (ax: number, az: number, ex: number, ez: number): void => { if (!civ.fence?.(c, ax, az, ex, ez, y0, wh)) fenceWall(c, ax, az, ex, ez, y0, wh, t, col, cap); };
  for (const q of [-1, 1]) { yard(q * x1, z0, q * x1, z1 + t / 2 - tur); yard(q * (x1 - tur), z1, q * (gw / 2 + 0.3), z1); }
  k.stage(1);
  for (const q of [-1, 1]) k.frustum(0.6, 0.6, wh + 1, 0.5, 0.5, era === 0 ? s.frame : s.base, q * (gw / 2 + 0.3), y0, z1); // 문기둥
  k.stage(3, 2).box(gw + 1.3, 0.24, 0.3, s.frame, 0, y0 + wh + 0.86, z1);
  drape(c, 0, y0 + wh + 0.1, z1 + 0.14, Math.min(1.2, gw * 0.5), 0.74, 0, true);
  if (civ.drill) civ.drill(c, -x1 + t, x1 - t, z0 + 0.5, z1 - t, y0);
  else { k.stage(3, 3); dummy(k, -x1 * 0.5, y0, (z0 + z1) / 2, s.frame, cloth, 0.3); if (W > 8) { dummy(k, -x1 * 0.15, y0, z1 - 1.2, s.frame, cloth, -0.4); spears(k, x1 * 0.55, y0, z0 + 0.6, 4); bench(k, x1 * 0.5, y0, z1 - 0.7, 1.5); } }
  if (level > 1) for (const q of [-1, 1]) place(c, q * (x1 - 0.55), z1 - 0.55, 1.5, 1.5, y0, wh + 2.4, { roof: 'small', windows: [0], sill: wh + 0.2, floors: 1, room: 0.2 }); // 2등급부터: 앞 모서리의 망대
  if (level > 2) for (const q of [-1, 1]) banner(c, q * (gw / 2 + 0.3), y0 + wh + 1, z1, 2.6, 1); // 3등급: 문기둥의 깃발
}

function outpost(c: Site): void {
  const { k, s, civ, era, level, w: W, h: H } = c, y0 = pad(c), R = W / 2, ph = clamp(H * 0.03, 0.2, 0.45), sw = (R - 0.45) * 1.4;
  k.stage(0).drum(R - 0.5, R - 0.36, ph, 8, s.base, 0, y0, 0);
  const cres = Math.max(clamp(H * 0.16, 1, 2.6), guardH(c) + 0.4), sh = civ.shaft(c, sw, y0 + ph, H - cres - 0.2), dw = Math.min(sh.w + 1.1, (R + c.eave - 0.1) * 1.38), y = sh.y + 0.2;
  if (era > 0) { door(c, 0, y0 + ph, sw / 2 + 0.02, Math.min(MAN.doorW, sw * 0.5), Math.min(MAN.door, (sh.y - y0) * 0.45), s.base, s.leaf, { bar: IRON }); steps(c, Math.min(1.8, sw * 0.6), ph + 0.012, s.pave, 0, y0, sw / 2 + 0.15, 0.3); } // 맨 윗단은 단보다 조금 높다(같은 높이면 윗면이 포개져 깜박인다)
  // 망대 마루와 가슴막이
  k.stage(3, 0).box(dw, 0.2, dw, s.frame, 0, sh.y);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * sh.w * 0.46, sh.y - 1.2, v * sh.w * 0.46], [q * (dw / 2 - 0.15), sh.y, v * (dw / 2 - 0.15)], 0.16, s.frame); // 마루를 받치는 까치발
  around(c, dw, dw, 0.3, len => civ.parapet(c, len, 0.3, y));
  // 봉화: 받침대 위의 쇠 바구니와 불
  const bs = cres / 1.0;
  k.stage(3, 3).piece(() => k.frustum(0.5 * bs, 0.5 * bs, cres * 0.62, 0.28 * bs, 0.28 * bs, era === 0 ? s.frame : s.base, 0, y, 0).drum(0.62 * bs, 0.34 * bs, cres * 0.38, 8, DARK, 0, y + cres * 0.62, 0));
  k.flame(0, y + cres * 0.86, 0, 1.25 * bs);
  if (level > 1) for (const f of [0, 1, 2, 3]) k.stage(3, 3).at(Math.sin((f * Math.PI) / 2) * (dw / 2 + 0.05), y + 0.95, Math.cos((f * Math.PI) / 2) * (dw / 2 + 0.05), (f * Math.PI) / 2, () => k.cloth([-0.35, 0, 0], [0.7, 0, 0], [0, -0.9, 0], f % 2 ? c.cloth : s.trim, 'wall')); // 2등급부터: 가슴막이에 건 방패 천
  if (level > 2) banner(c, -dw / 2 + 0.2, y, -dw / 2 + 0.2, cres + 0.7, 1.2);
}

function tower(c: Site): void {
  const { k, s, civ, era, level, w: W, h: H } = c, y0 = pad(c), R = W / 2, sw = (R - 0.1) * 1.4, stone = era === 0 ? s.frame : s.base;
  // 쏘는 자리: 새 크기에서는 높이 10m에 못 박는다. 등급이 오르면 그 위의 망루가 자란다.
  const deck = c.eave > 0 ? Math.min(10, H - 3.6) : H * 0.62, sh = civ.shaft(c, sw, y0, deck), dw = Math.min(sh.w + 0.9, (R + c.eave) * 1.4), y = sh.y + 0.18;
  door(c, 0, y0, sw / 2 + 0.02, Math.min(MAN.doorW, sw * 0.42), Math.min(MAN.door, deck * 0.4), stone, s.leaf, { bar: IRON });
  // 성벽 위의 길에서 드나드는 옆문
  const walk = sizeOf('wall', era, level).h - guardH(c) - 0.1;
  if (era > 0 && walk + 2.2 < deck) for (const q of [-1, 1]) k.stage(2, 1).box(0.08, 2, 0.9, NIGHT, q * (sw / 2 - (walk / deck) * (sw - sh.w) * 0.5 + 0.02), walk + 0.1, 0);
  k.stage(3, 0).box(dw, 0.18, dw, stone, 0, sh.y);
  for (const f of [0, 1, 2, 3]) for (const u of [-0.3, 0.3]) { const a = (f * Math.PI) / 2, sx = Math.sin(a), cx = Math.cos(a); k.box(0.26, 0.4, 0.26, stone, sx * (dw / 2 - 0.2) + cx * u * dw, sh.y - 0.4, cx * (dw / 2 - 0.2) - sx * u * dw); } // 내민 마루를 받치는 받침돌
  around(c, dw, dw, 0.34, len => civ.parapet(c, len, 0.34, y));
  // 쏘는 자리 위: 낮으면 지붕 달린 망루, 높으면 좁은 몸이 한 번 더 솟고 그 위에 망루를 올린다.
  const rw = dw - 0.76;
  if (H - y > 5) {
    const up = civ.shaft(c, Math.max(1.5, sh.w - 0.6), y, H - 3.1), uw = Math.min(rw, up.w + 0.7);
    k.stage(3, 0).box(uw + 0.3, 0.16, uw + 0.3, stone, 0, up.y);
    lookout(c, uw, up.y + 0.16, H, s.frame, true);
  } else if (H - y > 1.6) lookout(c, rw, y, H, s.frame);
  if (level > 1) for (const f of [0, 2]) k.stage(3, 3).at(0, y - 0.5, (f ? -1 : 1) * (sh.w / 2 + 0.09), f ? Math.PI : 0, () => k.cloth([-dw * 0.25, 0, 0], [dw * 0.5, 0, 0], [0, -0.8, 0], c.cloth, 'wall')); // 2등급부터: 진영 색 천
}

function wall(c: Site): void {
  const { k, s, civ, era, level, w: L, d: T, h: H } = c;
  if (era === 0) { // 통나무 울: 흙 둔덕 → 버팀목과 가로대 → 뾰족한 말뚝 → 디딤널
    const n = Math.max(6, Math.round(L / 0.5)), sw = L / n, bank = Math.min(0.8, H * 0.25), z = T * 0.12;
    k.stage(0).frustum(L, T, bank, L, T * 0.5, SOIL, 0, 0, 0);
    k.stage(1);
    for (const u of bays(L, 2.8, 2)) k.beam([u, 0.1, -T * 0.42], [u, H * 0.6, z - 0.1], 0.2, s.frame);
    k.box(L, 0.16, 0.14, s.frame, 0, H * 0.36, z - sw / 2 - 0.05).box(L, 0.16, 0.14, s.frame, 0, H * 0.66, z - sw / 2 - 0.05);
    k.stage(2);
    for (let g = 0; g < 3; g++) k.piece(() => {
      for (let i = Math.round((n * g) / 3); i < Math.round((n * (g + 1)) / 3); i++) {
        const x = (i + 0.5) * sw - L / 2, hh = H - 0.5 - ((i * 7) % 3) * 0.1, tone = i % 2 ? LOG : shade(LOG, 0.05);
        k.frustum(sw * 0.96, sw * 0.96, hh, sw * 0.86, sw * 0.86, tone, x, 0.1, z).frustum(sw * 0.86, sw * 0.86, 0.5, 0, 0, shade(tone, 0.06), x, 0.1 + hh, z);
      }
    });
    k.stage(3, 2).box(L, 0.1, T * 0.36, PLANK, 0, H * 0.42, -T * 0.22).box(L, 0.08, 0.06, ROPE, 0, H * 0.7, z + sw / 2 + 0.01);
    return;
  }
  // 돌벽: 기초 → 부벽 → 세 켜 → 걷는 바닥과 가슴막이
  const walk = H - guardH(c) - 0.12, tb = T - 0.3, lean = Math.min(0.14, tb * 0.08), tt = tb - lean * 2, col = era === 1 ? [shade(s.base, -0.05), s.base, shade(s.base, 0.04)] : [s.base, s.wall, shade(s.wall, 0.03)];
  k.stage(0).box(L, 0.3, T, shade(s.base, -0.08), 0, 0, 0);
  k.stage(1);
  for (const u of bays(L, 3, 2)) for (const v of [-1, 1]) k.frustum(0.7, 0.28, (walk - 0.3) * (level > 1 ? 0.96 : 0.7), 0.5, 0.12, era === 1 ? s.pave : s.base, u, 0.3, v * (T / 2 - 0.14)); // 부벽
  k.stage(2);
  for (let i = 0; i < 3; i++) { const p = (lean * 2 * i) / 3, q = (lean * 2 * (i + 1)) / 3; k.frustum(L, tb - p, (walk - 0.3) / 3, L, tb - q, col[i], 0, 0.3 + ((walk - 0.3) * i) / 3, 0); }
  civ.course?.(c, L, tb, 0.3, walk - 0.3, lean, [0, 2]);
  k.stage(3, 1).box(L, 0.12, tt + 0.24, s.pave, 0, walk);
  civ.parapet(c, L, tt + 0.2, walk + 0.12);
  k.stage(3, 2).box(L, 0.45, 0.24, col[2], 0, walk + 0.12, -(tt / 2 - 0.02));
  if (level > 2) fire(c, L * 0.3, walk + 0.12, -tt * 0.1, 0.8); // 3등급: 벽 위의 불 그릇
}

function gate(c: Site): void {
  const { k, s, civ, era, level, w: L, d: T, h: H } = c, y0 = 0.1, g = guardH(c), stone = era === 0 ? s.frame : s.base;
  // 뚫린 길: 새 크기에서는 너비 6m, 높이 4.4m. 옛 크기에서도 사람 키(2.4m)는 넘긴다.
  const tw = clamp(L * 0.25, 0.8, 3), pw = L - tw * 2, ph = clamp(H - g - (era ? 0.8 : 0.3) - 0.24, MAN.door, 4.4), tx = L / 2 - tw / 2, side = Math.min(tw, T) - 0.1, t = T * 0.7;
  k.stage(0).box(L, y0, T, s.pave, 0, 0, 0);
  // 길 위: 곧은 인방이나 아치, 그 위의 다리
  let top = civ.portal?.(c, pw, ph, t, y0) || 0;
  if (!top) {
    if (era === 0) { k.stage(1); for (const v of [-1, 1]) k.box(pw + 0.6, 0.3, 0.3, s.frame, 0, y0 + ph, v * (t / 2 - 0.15)); top = y0 + ph + 0.3; }
    else { k.stage(1).box(pw + 0.4, 0.7, t, era === 1 ? s.pave : s.base, 0, y0 + ph); top = y0 + ph + 0.7; }
  }
  k.stage(3, 1).box(pw + 0.1, 0.14, t + 0.3, era === 0 ? PLANK : s.pave, 0, top);
  const bridge = top + 0.14, raised = H - bridge > g + 1.2;
  // 양옆 문루: 가슴막이의 끝이 H에 온다. 다리보다 낮아지지는 않는다.
  const deck = Math.max(H - g, bridge) - 0.18;
  for (const q of [-1, 1]) k.at(q * tx, 0, 0, 0, () => {
    const sh = civ.shaft(c, side, y0, deck), dw = Math.min(side, sh.w + 0.5);
    k.stage(3, 0).box(dw, 0.18, dw, stone, 0, sh.y);
    around(c, dw, dw, 0.3, (len, f) => { if (raised || f !== (q > 0 ? 3 : 1)) civ.parapet(c, len, 0.3, sh.y + 0.18); });
  });
  if (H - bridge > 4.2) place(c, 0, 0, pw - 0.1, t, bridge, H - 0.5, { roof: 'small', windows: [0, 2], floors: 1, room: 0.3 }); // 다리 위의 문루 방
  else for (const v of [1, -1]) k.at(0, 0, v * (t / 2 + 0.15 - 0.17), v > 0 ? 0 : Math.PI, () => civ.parapet(c, pw, 0.34, bridge));
  // 안쪽으로 열어 둔 문짝 둘
  const lw = Math.min(pw / 2, T) * 0.94;
  for (const q of [-1, 1]) k.stage(3, 0).piece(() => { k.box(0.16, ph * 0.95, lw, s.leaf, q * (pw / 2 - 0.1), y0, 0); for (const v of [0.25, 0.7]) k.box(0.2, 0.12, lw + 0.02, IRON, q * (pw / 2 - 0.1), y0 + ph * v, 0); });
  drape(c, 0, Math.max(y0 + ph + 0.1, top - 1.5), t / 2 + 0.08, Math.min(1.6, pw * 0.4), Math.min(1.3, top - y0 - ph + 0.5));
  if (level > 1) for (const q of [-1, 1]) fire(c, q * tx, deck + 0.36, 0, Math.min(0.9, side * 0.4)); // 2등급부터: 문루 위의 불 그릇
  if (level > 2) for (const q of [-1, 1]) banner(c, q * tx - side * 0.3, deck + 0.36, -side * 0.3, g + 1.2, Math.min(1.2, side * 0.6)); // 3등급: 문루의 깃발
}

type Plan = (c: Site) => void;
const PLANS: Partial<Record<BuildingType, Plan>> = { house, storehouse, workshop, barracks, outpost, tower, wall, gate, ...LANDMARKS, monument, observatory };

export type BuildingModel = ReturnType<Kit['build']>;
const cache = new Map<string, BuildingModel>();
/** 옛 성벽과 성문 한 칸의 길이와 두께, 성문에 뚫린 길의 너비(builds/old/layouts.ts) */
const OLD_BARRIER = { w: 3.5, d: 1.1, way: 1.6 };
const boxOf = (g: THREE.BufferGeometry): THREE.Box3 => { g.computeBoundingBox(); return g.boundingBox!; };
/**
 * 아직 새 크기로 옮기지 않은 건물을 새 터에 맞춰 그린다(임시). 옛 모델은 사람보다 작게 지어져 있어서, 통째로 키워 문과 사람 키를 맞추고 밑변이 부딪히는 자리와 같아지게 한다.
 * 성벽과 성문은 칸이 이어져야 하므로 길이, 두께, 높이를 따로 맞춘다. 문명의 새 모델이 들어오면(builds/index.ts의 READY) 쓰이지 않는다.
 */
function grown(type: BuildingType, f: FactionId, era: LookEra, level: number): BuildingModel {
  const size = sizeOf(type, era, level), old = (lv: number, pad: number): BuildingModel => { const k = new Kit().alive(); oldBuilding(k, type, f, era, lv, pad); return k.build(); };
  const scale = (m: BuildingModel, x: number, y: number, z: number): BuildingModel => {
    m.solid.scale(x, y, z); m.glow?.scale(x, y, z);
    const lit = m.glow?.getAttribute('lit'); // 불꽃의 높이와 불이 나는 자리도 함께 키운다.
    if (lit) for (let i = 0; i < lit.count; i++) lit.setY(i, lit.getY(i) * y);
    for (const p of m.life ?? []) { p.x *= x; p.y *= y; p.z *= z; p.size *= y; }
    return m;
  };
  if (type === 'wall' || type === 'gate') {
    // 성문은 뚫린 길의 너비를 규칙에 맞춘다(새 크기에서 6m). 그만큼 넓어진 기둥은 옆 칸 성벽 속으로 조금 들어간다.
    const x = type === 'gate' ? (size.w - 2 * clamp(size.w * 0.25, 0.8, 3)) / OLD_BARRIER.way : size.w / OLD_BARRIER.w;
    return scale(old(level, 0), x, sizeOf(type, era, 1).h / boxOf(old(1, 0).solid).max.y, size.d / OLD_BARRIER.d);
  }
  // 마당을 빼고 지은 몸의 크기를 재서 밑변과 높이를 넘지 않는 가장 큰 배율을 고른다. 마당은 그 배율로 키웠을 때 밑변에 맞도록 미리 줄여 깐다.
  const b = boxOf(old(level, 0.3).solid), s = Math.max(1, Math.min(size.w / (2 * Math.max(-b.min.x, b.max.x)), size.d / (2 * Math.max(-b.min.z, b.max.z)), size.h / b.max.y));
  return scale(old(level, Math.min(size.w, size.d) / 2 / s), s, s, s);
}

/** 건물 몸과 따로 그리는 부분. spin은 터의 가운데를 지나는 세로축으로 초당 도는 각이다. */
export interface ExtraModel extends BuildingModel { spin: number }
const extras = new Map<string, ExtraModel | null>();
/**
 * 건물 몸과 따로 그리는 부분: 발사대 위에서 자라는 우주선(parts는 다 만든 부품의 수)과, 다 지은 불가사의의 도는 부분(등대의 불, 하늘 귀의 접시).
 * 그런 것이 없는 건물이나 아직 부품이 없는 발사대는 null이다.
 */
export function extraModel(type: BuildingType, f: FactionId, parts = 0): ExtraModel | null {
  if (!hasExtra(type) || (type === 'launchpad' && parts < 1)) return null;
  const pad = type === 'launchpad', key = `${type}|${pad ? `${f}|${parts}` : ''}`;
  let hit = extras.get(key);
  if (hit === undefined) extras.set(key, (hit = pad ? { ...rocketModel(parts, f, FACTIONS[f].color, sizeOf(type, 0)), spin: 0 } : turningModel(type, sizeOf(type, 0))));
  return hit;
}
/**
 * 건물 모델. level은 건물 등급(1~3)이다. 같은 인자에는 늘 같은 결과를 돌려준다.
 * steps가 있으면 solid의 삼각형이 세워지는 차례로 놓여 있다: ends[i]는 i번째 조각까지의 꼭짓점 수, stage[i]는 그 조각의 짓는 단계(0 터, 1 뼈대, 2 벽, 3 지붕과 마무리).
 * life는 연기와 김, 불빛이 나는 자리다. 천이 있으면 solid에 sway가, 빛에는 lit이 붙어 있어 life.ts의 재질로 그리면 움직인다.
 */
export function buildingModel(type: BuildingType, f: FactionId, age: Era, level = 1): BuildingModel {
  const era = lookEra(age); // 모습이 없는 새 시대는 앞 시대의 모습으로 그린다.
  const great = isGreat(type), key = `${type}|${f}|${great ? '' : `${era}|${level}`}`, hit = cache.get(key);
  if (hit) return hit;
  const k = new Kit().alive(), civ = READY[f], lv = Math.max(1, Math.min(3, Math.round(level))), own = civ?.special?.[type], plan = PLANS[type];
  let out: BuildingModel;
  if (great) out = greatModel(type, FACTIONS[f].color, sizeOf(type, 0))!; // 불가사의와 발사대는 문명의 색만 따른다
  else if (civ && (own || plan)) { // 문명만의 모습이 없거나 이 시대에는 쓰지 않으면(false) 공통 짜임으로 그린다
    const site: Site = { k, f, civ, s: civ.styles[era], era, level: lv, cloth: FACTIONS[f].color, ...sizeOf(type, era, lv), eave: 0.6 };
    if (!own || own(site) === false) plan?.(site);
    out = k.build();
  }
  else out = grown(type, f, era, lv); // 아직 새 크기로 옮기지 않은 문명과 건물
  cache.set(key, out);
  return out;
}
