import "server-only";

import {
  BedrockRuntimeClient,
  GetAsyncInvokeCommand,
  InvokeModelCommand,
  StartAsyncInvokeCommand,
} from "@aws-sdk/client-bedrock-runtime";

import { bedrockConfig, EMBEDDING, VIDEO_EXTENSIONS } from "./config";

// Request bodies follow https://docs.aws.amazon.com/nova/latest/userguide/embeddings-schema.html

let client: { region: string; bedrock: BedrockRuntimeClient } | undefined;

function bedrock(): BedrockRuntimeClient {
  const { region } = bedrockConfig();
  if (!client || client.region !== region) {
    client = { region, bedrock: new BedrockRuntimeClient({ region }) };
  }
  return client.bedrock;
}

export function novaVideoFormat(contentType: string): string {
  const format = VIDEO_EXTENSIONS[contentType as keyof typeof VIDEO_EXTENSIONS];
  if (!format) throw new Error(`Unsupported content type: ${contentType}`);
  return format;
}

export async function startVideoEmbeddingJob(input: {
  videoId: string;
  videoS3Uri: string;
  contentType: string;
  outputS3Uri: string;
}): Promise<string> {
  const { modelId } = bedrockConfig();
  const { invocationArn } = await bedrock().send(
    new StartAsyncInvokeCommand({
      modelId,
      // Idempotency token: a retried call returns the same job instead of starting another.
      clientRequestToken: input.videoId,
      modelInput: {
        schemaVersion: "nova-multimodal-embed-v1",
        taskType: "SEGMENTED_EMBEDDING",
        segmentedEmbeddingParams: {
          embeddingPurpose: "GENERIC_INDEX",
          embeddingDimension: EMBEDDING.dimension,
          video: {
            format: novaVideoFormat(input.contentType),
            source: { s3Location: { uri: input.videoS3Uri } },
            embeddingMode: "AUDIO_VIDEO_COMBINED",
            segmentationConfig: { durationSeconds: EMBEDDING.segmentSeconds },
          },
        },
      },
      outputDataConfig: { s3OutputDataConfig: { s3Uri: input.outputS3Uri } },
    }),
  );
  if (!invocationArn) throw new Error("Bedrock returned no invocation ARN");
  return invocationArn;
}

export type EmbeddingJobStatus =
  | { status: "InProgress" }
  | { status: "Completed"; outputS3Uri?: string }
  | { status: "Failed"; message: string };

export async function getEmbeddingJob(invocationArn: string): Promise<EmbeddingJobStatus> {
  const job = await bedrock().send(new GetAsyncInvokeCommand({ invocationArn }));
  switch (job.status) {
    case "Completed":
      return { status: "Completed", outputS3Uri: job.outputDataConfig?.s3OutputDataConfig?.s3Uri };
    case "Failed":
      return { status: "Failed", message: job.failureMessage || "The embedding job failed." };
    default:
      return { status: "InProgress" };
  }
}

export function invocationJobId(invocationArn: string): string {
  return invocationArn.slice(invocationArn.lastIndexOf("/") + 1);
}

interface InvokeEmbeddingResponse {
  embeddings?: { embeddingType?: string; embedding?: number[] }[];
}

export async function embedQuery(text: string): Promise<number[]> {
  const { modelId } = bedrockConfig();
  const response = await bedrock().send(
    new InvokeModelCommand({
      modelId,
      contentType: "application/json",
      accept: "application/json",
      body: JSON.stringify({
        schemaVersion: "nova-multimodal-embed-v1",
        taskType: "SINGLE_EMBEDDING",
        singleEmbeddingParams: {
          embeddingPurpose: "VIDEO_RETRIEVAL",
          embeddingDimension: EMBEDDING.dimension,
          text: { truncationMode: "END", value: text },
        },
      }),
    }),
  );
  const body = JSON.parse(new TextDecoder().decode(response.body)) as InvokeEmbeddingResponse;
  const embedding = body.embeddings?.[0]?.embedding;
  if (!Array.isArray(embedding) || embedding.length !== EMBEDDING.dimension) {
    throw new Error("Bedrock returned no embedding of the expected size");
  }
  return embedding;
}
