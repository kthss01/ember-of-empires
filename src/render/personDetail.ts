import type * as THREE from 'three';
import { arrow, blade, BODIES, body, bow, club, forearm, gun, shield, shin, sling, spear, string, thigh, upperArm } from './npcParts';

type Make = () => THREE.BufferGeometry;

/**
 * 가까이 보이는 사람의 부품. 몸은 종류마다 하나이고 팔다리와 무기는 함께 쓴다.
 * 한 사람이 삼각형 2,500개를 넘지 않는다.
 */
export const DETAIL: Record<string, Make> = {
  ...Object.fromEntries(BODIES.map((kind): [string, Make] => [kind, () => body(kind, true)])),
  thigh, shin, upperArm, forearm,
  spear, bow: () => bow(true), gun, blade, club, sling, shield: () => shield(true), arrow, string,
};
