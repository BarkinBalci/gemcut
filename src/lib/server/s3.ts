import "server-only";

import {
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
  S3ServiceException,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { storageConfig, UPLOAD_PART_SIZE, UPLOAD_URL_TTL_SEC } from "./config";

let client: { region: string; s3: S3Client } | undefined;

function s3(): S3Client {
  const { region } = storageConfig();
  if (!client || client.region !== region) {
    client = {
      region,
      s3: new S3Client({
        region,
        // The default signs an empty body's checksum into presigned UploadPart URLs, failing the browser's PUT.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      }),
    };
  }
  return client.s3;
}

function bucket(): string {
  return storageConfig().bucket;
}

export function s3Uri(key: string): string {
  return `s3://${bucket()}/${key}`;
}

export function parseS3Uri(uri: string): { bucket: string; key: string } | undefined {
  const match = /^s3:\/\/([^/]+)\/(.+)$/.exec(uri);
  return match ? { bucket: match[1], key: match[2] } : undefined;
}

export function isS3Error(error: unknown, ...names: string[]): boolean {
  return error instanceof S3ServiceException && names.includes(error.name);
}

export function partCount(sizeBytes: number): number {
  return Math.max(1, Math.ceil(sizeBytes / UPLOAD_PART_SIZE));
}

export async function createMultipartUpload(key: string, contentType: string): Promise<string> {
  const { UploadId } = await s3().send(
    new CreateMultipartUploadCommand({ Bucket: bucket(), Key: key, ContentType: contentType }),
  );
  if (!UploadId) throw new Error("S3 returned no upload id");
  return UploadId;
}

export async function presignUploadParts(
  key: string,
  uploadId: string,
  parts: number,
): Promise<{ partNumber: number; url: string }[]> {
  const client = s3();
  const Bucket = bucket();
  return Promise.all(
    Array.from({ length: parts }, async (_, index) => {
      const partNumber = index + 1;
      const url = await getSignedUrl(
        client,
        new UploadPartCommand({ Bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }),
        { expiresIn: UPLOAD_URL_TTL_SEC },
      );
      return { partNumber, url };
    }),
  );
}

export async function completeMultipartUpload(
  key: string,
  uploadId: string,
  parts: { partNumber: number; etag: string }[],
): Promise<void> {
  await s3().send(
    new CompleteMultipartUploadCommand({
      Bucket: bucket(),
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: parts.map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
      },
    }),
  );
}

export async function objectSize(key: string): Promise<number | undefined> {
  try {
    const { ContentLength } = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return ContentLength;
  } catch (error) {
    if (isS3Error(error, "NotFound", "NoSuchKey")) return undefined;
    throw error;
  }
}

export async function deleteObject(key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

export async function presignPlayback(key: string, contentType: string, ttlSec: number): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({ Bucket: bucket(), Key: key, ResponseContentType: contentType }),
    { expiresIn: ttlSec },
  );
}

export async function readText(key: string): Promise<string | undefined> {
  try {
    const { Body } = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
    if (!Body) return undefined;
    return await Body.transformToString("utf-8");
  } catch (error) {
    if (isS3Error(error, "NoSuchKey", "NotFound")) return undefined;
    throw error;
  }
}

export async function listKeys(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let ContinuationToken: string | undefined;
  do {
    const page = await s3().send(
      new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken }),
    );
    for (const object of page.Contents ?? []) {
      if (object.Key) keys.push(object.Key);
    }
    ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (ContinuationToken);
  return keys;
}

export function bucketName(): string {
  return bucket();
}
