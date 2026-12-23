import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";

const MAX_COVER_SIZE = 5 * 1024 * 1024;
const MAX_ASSET_SIZE = 15 * 1024 * 1024;

let client: S3Client | undefined;

function getCoverExtension(contentType: string) {
  switch (contentType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return null;
  }
}

function getStorage() {
  const endpoint = process.env.S3_ENDPOINT;
  const region = process.env.S3_REGION;
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("S3-compatible notebook storage is not fully configured.");
  }

  client ??= new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });

  return { client, bucket };
}

export function isSupportedNotebookCover(file: File) {
  return (
    file.size > 0 &&
    file.size <= MAX_COVER_SIZE &&
    getCoverExtension(file.type) !== null
  );
}

export async function uploadNotebookCover(
  ownerId: number,
  file: File,
): Promise<{ key: string; contentType: string }> {
  if (!isSupportedNotebookCover(file)) {
    throw new Error("Choose a PNG, JPEG, or WebP image up to 5 MB.");
  }

  const extension = getCoverExtension(file.type);
  if (!extension) {
    throw new Error("Choose a PNG, JPEG, or WebP image up to 5 MB.");
  }
  const key = `notebooks/${ownerId}/covers/${randomUUID()}.${extension}`;
  const { client: storageClient, bucket } = getStorage();

  await storageClient.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
      CacheControl: "private, max-age=31536000, immutable",
    }),
  );

  return { key, contentType: file.type };
}

export async function getNotebookCoverObject(key: string) {
  const { client: storageClient, bucket } = getStorage();
  return storageClient.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

export async function deleteNotebookCover(key: string) {
  const { client: storageClient, bucket } = getStorage();
  await storageClient.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

export function isSupportedNotebookAsset(file: File) {
  return file.size > 0 && file.size <= MAX_ASSET_SIZE;
}

export async function uploadNotebookAsset(
  ownerId: number,
  notebookId: number,
  assetId: string,
  file: File,
) {
  if (!isSupportedNotebookAsset(file)) {
    throw new Error("Files must be between 1 byte and 15 MB.");
  }
  const key = `notebooks/${ownerId}/assets/${notebookId}/${assetId}`;
  const { client: storageClient, bucket } = getStorage();
  await storageClient.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type || "application/octet-stream",
      ContentDisposition: "attachment",
      CacheControl: "private, no-store",
    }),
  );
  return key;
}

export async function getNotebookAssetObject(key: string) {
  const { client: storageClient, bucket } = getStorage();
  return storageClient.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}
