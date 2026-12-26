import type * as THREE from 'three';
import { BODIES, body, bow, cargo, limb, pole, shadowBody, shadowPole, shadowShield, shield } from './npcParts';

type Make = () => THREE.BufferGeometry;

/**
 * 멀리 보이는 사람의 부품. 용병과 주민은 몸 한 벌(merc)을, 야만인은 다른 한 벌(band)을 함께 쓰며 문명과 시대에 따라 부분을 골라 켠다.
 * 팔다리(limb)와 긴 무기(pole)는 한 모양을 늘여 쓴다. 한 사람이 그림자까지 합쳐 삼각형 350개를 넘지 않는다.
 */
export const PERSON: Record<string, Make> = {
  ...Object.fromEntries(BODIES.map((kind): [string, Make] => [kind, () => body(kind, false)])),
  limb, pole, bow: () => bow(false), shield: () => shield(false),
};

/** 그림자만 드리우는 부품. 가까이 있든 멀리 있든 누구에게나 같은 모양을 쓴다. */
export const SHADOW: Record<string, Make> = { body: shadowBody, limb, pole: shadowPole, shield: shadowShield };

/** 등에 진 짐. 가까이서도 멀리서도 같은 모양을 쓴다. */
export const CARGO: Make = cargo;
