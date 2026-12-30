import "server-only";

import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

export type AuditArchiveStore = {
  bucket: string;
  putObject(input: { key: string; body: string; contentType: string }): Promise<void>;
  getObject(key: string): Promise<string | null>;
  headObject(key: string): Promise<boolean>;
};

export type AuditArchiveConfig = {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  objectLockMode?: "GOVERNANCE" | "COMPLIANCE";
  objectLockDays?: number;
};

export function readAuditArchiveConfig(
  env: NodeJS.ProcessEnv = process.env
): AuditArchiveConfig | null {
  const bucket = env.AUDIT_ARCHIVE_S3_BUCKET?.trim() ?? "";
  const region =
    env.AUDIT_ARCHIVE_AWS_REGION?.trim() || env.AWS_REGION?.trim() || "";
  const accessKeyId = env.AUDIT_ARCHIVE_AWS_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.AUDIT_ARCHIVE_AWS_SECRET_ACCESS_KEY?.trim() ?? "";
  if (!bucket || !region || !accessKeyId || !secretAccessKey) return null;
  if (bucket === env.AWS_S3_BUCKET?.trim()) return null;

  const mode = env.AUDIT_ARCHIVE_OBJECT_LOCK_MODE?.trim().toUpperCase();
  const days = Number(env.AUDIT_ARCHIVE_OBJECT_LOCK_DAYS ?? "");
  const objectLockMode =
    mode === "GOVERNANCE" || mode === "COMPLIANCE" ? mode : undefined;
  const objectLockDays =
    objectLockMode && Number.isInteger(days) && days > 0 ? days : undefined;

  return {
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    objectLockMode: objectLockDays ? objectLockMode : undefined,
    objectLockDays,
  };
}

export function createS3AuditArchiveStore(
  config: AuditArchiveConfig
): AuditArchiveStore {
  const client = new S3Client({
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    bucket: config.bucket,
    async putObject(input) {
      const retainUntil =
        config.objectLockMode && config.objectLockDays
          ? new Date(Date.now() + config.objectLockDays * 24 * 60 * 60 * 1000)
          : undefined;
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          ObjectLockMode: config.objectLockMode,
          ObjectLockRetainUntilDate: retainUntil,
        })
      );
    },
    async getObject(key) {
      try {
        const response = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: key })
        );
        if (!response.Body) return null;
        return Buffer.from(await response.Body.transformToByteArray()).toString(
          "utf8"
        );
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (name === "NoSuchKey" || name === "NotFound") return null;
        throw error;
      }
    },
    async headObject(key) {
      try {
        await client.send(
          new HeadObjectCommand({ Bucket: config.bucket, Key: key })
        );
        return true;
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        const status =
          typeof error === "object" && error && "$metadata" in error
            ? (error as { $metadata?: { httpStatusCode?: number } }).$metadata
                ?.httpStatusCode
            : undefined;
        if (name === "NotFound" || name === "NoSuchKey" || status === 404) {
          return false;
        }
        throw error;
      }
    },
  };
}

export function resolveAuditArchiveStore(
  store?: AuditArchiveStore | null
): AuditArchiveStore | null {
  if (store) return store;
  const config = readAuditArchiveConfig();
  if (!config) return null;
  return createS3AuditArchiveStore(config);
}
