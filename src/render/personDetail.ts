import type * as THREE from 'three';
import { arrow, blade, BODIES, body, bow, club, forearm, gun, shield, shin, sling, spear, string, thigh, upperArm } from './npcParts';

type Make = () => THREE.BufferGeometry;

/**
 * 가까이 보이는 사람의 부품. 용병과 주민은 몸 한 벌(merc)을, 야만인은 다른 한 벌(band)을 함께 쓰며 문명과 시대에 따라 부분을 골라 켠다.
 * 팔다리와 무기는 함께 쓴다. 한 사람이 삼각형 2,500개를 넘지 않는다.
 */
export const DETAIL: Record<string, Make> = {
  ...Object.fromEntries(BODIES.map((kind): [string, Make] => [kind, () => body(kind, true)])),
  thigh, shin, upperArm, forearm,
  spear, bow: () => bow(true), gun, blade, club, sling, shield: () => shield(true), arrow, string,
};
