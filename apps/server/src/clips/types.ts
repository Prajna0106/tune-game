export type ClipConfig = {
  storage: 'local' | 's3';
  /** Folder served in local mode */
  clipDir: string;
  /** Public base of this server, used for local signed URLs, e.g. http://localhost:3001 */
  publicBaseUrl: string;
  ttlSeconds: number;
  /** HMAC secret for local URLs. Random per process if empty. */
  secret?: string;
  s3?: { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };
};

/** Gives out short-lived URLs that contain only the random clip key. */
export interface ClipService {
  urlFor(clipKey: string, now: number): Promise<string>;
}

/** Write side of the clip storage. Old clips are never deleted: a running game may still need them. */
export interface ClipStore {
  /** Copies a finished clip into storage. The caller removes `file`. */
  save(clipKey: string, file: string): Promise<void>;
}
