/** 꾸러미를 묶어 진짜로 켜고 붙어 본다. 틀린 것들을 돌려준다. 모두 맞으면 비어 있다. */
export function smoke(log?: (text: string) => void): Promise<string[]>;
export interface Guest { heard: unknown[]; refused: number; closed: number; ready: Promise<unknown>; say(m: unknown): void; wait(t: string, ms?: number): Promise<unknown> }
export function guest(port: number, options?: { origin?: string; headers?: Record<string, string>; path?: string }): Guest;
