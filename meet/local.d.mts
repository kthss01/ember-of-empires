export function open(port?: number): Promise<{ port: number; rooms: Map<string, { heard: number }>; close(): void }>;
