import "server-only";

import {
  CreateJobCommand,
  GetJobCommand,
  MediaConvertClient,
  type JobSettings,
  type OutputGroup,
} from "@aws-sdk/client-mediaconvert";

import { mediaConvertConfig, PREVIEWS } from "./config";

// The SDK sends requests to the regional endpoint. DescribeEndpoints and account endpoints are
// deprecated ("no longer required"), so the client needs nothing but the Region.

let client: { region: string; mediaConvert: MediaConvertClient } | undefined;

function mediaConvert(): MediaConvertClient {
  const { region } = mediaConvertConfig();
  if (!client || client.region !== region) {
    client = { region, mediaConvert: new MediaConvertClient({ region }) };
  }
  return client.mediaConvert;
}

/** Whole seconds, so a 10-minute video gets PREVIEWS.maxFrames frames 15 s apart. */
export function frameIntervalSec(durationSec: number): number {
  return Math.max(1, Math.ceil(durationSec / PREVIEWS.maxFrames));
}

function fileGroup(name: string, destination: string, outputs: OutputGroup["Outputs"]): OutputGroup {
  return {
    Name: name,
    // Destination ends in the file's base name: <prefix>playback.mp4, <prefix>frames/frame.0000000.jpg
    OutputGroupSettings: { Type: "FILE_GROUP_SETTINGS", FileGroupSettings: { Destination: destination } },
    Outputs: outputs,
  };
}

/**
 * Everything stays in MediaConvert's Basic tier: single-pass AVC, frame capture and audio-only MP3.
 * Prices: https://aws.amazon.com/mediaconvert/pricing/
 */
export function previewJobSettings(input: {
  videoS3Uri: string;
  /** s3://bucket/media/<id>/ */
  outputS3Prefix: string;
  frameIntervalSec: number;
}): JobSettings {
  const prefix = input.outputS3Prefix;
  return {
    Inputs: [
      {
        FileInput: input.videoS3Uri,
        // Phones store portrait video as landscape plus a rotation flag.
        VideoSelector: { Rotate: "AUTO" },
        AudioSelectors: { "Audio Selector 1": { DefaultSelection: "DEFAULT" } },
      },
    ],
    OutputGroups: [
      fileGroup("playback", `${prefix}playback`, [
        {
          // The moov box first, so browsers play and seek before the whole file arrives.
          ContainerSettings: { Container: "MP4", Mp4Settings: { MoovPlacement: "PROGRESSIVE_DOWNLOAD" } },
          VideoDescription: {
            // At most 1080p: the HD price covers 720p to 1080p alike. Portrait video fits the
            // 1080 height, as the 16:9 viewer shows it. Smaller video keeps its size.
            Width: 1920,
            Height: 1080,
            ScalingBehavior: "FIT_NO_UPSCALE",
            Sharpness: 100,
            CodecSettings: {
              Codec: "H_264",
              H264Settings: {
                // Quality 7 is AWS's level for desktop and tablet screens; simple scenes take far
                // fewer bits than the 5 Mbps ceiling.
                RateControlMode: "QVBR",
                QvbrSettings: { QvbrQualityLevel: 7 },
                MaxBitrate: 5_000_000,
                QualityTuningLevel: "SINGLE_PASS_HQ",
                CodecProfile: "HIGH",
                CodecLevel: "AUTO",
                // A keyframe every 2 s keeps scrubbing and seeking quick.
                GopSize: 2,
                GopSizeUnits: "SECONDS",
                SceneChangeDetect: "TRANSITION_DETECTION",
                FramerateControl: "INITIALIZE_FROM_SOURCE",
              },
            },
          },
          AudioDescriptions: [
            {
              AudioSourceName: "Audio Selector 1",
              CodecSettings: {
                Codec: "AAC",
                AacSettings: {
                  CodecProfile: "LC",
                  CodingMode: "CODING_MODE_2_0",
                  RateControlMode: "CBR",
                  Bitrate: 128_000,
                  SampleRate: 48_000,
                },
              },
            },
          ],
        },
      ]),
      // The waveform's source: every browser's decodeAudioData reads MP3. 32 kbps mono is 2.4 MB
      // for 10 minutes, and the envelope needs no more.
      fileGroup("audio", `${prefix}audio`, [
        {
          ContainerSettings: { Container: "RAW" },
          Extension: "mp3",
          AudioDescriptions: [
            {
              AudioSourceName: "Audio Selector 1",
              CodecSettings: {
                Codec: "MP3",
                Mp3Settings: { Channels: 1, RateControlMode: "CBR", Bitrate: 32_000, SampleRate: 22_050 },
              },
            },
          ],
        },
      ]),
      // The first frame, then one every frameIntervalSec. 480px on the long side covers a 2x
      // display's timeline cell and the home card.
      fileGroup("frames", `${prefix}frames/frame`, [
        {
          ContainerSettings: { Container: "RAW" },
          VideoDescription: {
            Width: 480,
            Height: 480,
            ScalingBehavior: "FIT_NO_UPSCALE",
            Sharpness: 100,
            CodecSettings: {
              Codec: "FRAME_CAPTURE",
              FrameCaptureSettings: {
                FramerateNumerator: 1,
                FramerateDenominator: input.frameIntervalSec,
                MaxCaptures: PREVIEWS.maxFrames,
                Quality: 70,
              },
            },
          },
        },
      ]),
    ],
  };
}

export async function startPreviewJob(input: {
  videoId: string;
  videoS3Uri: string;
  outputS3Prefix: string;
  frameIntervalSec: number;
}): Promise<string> {
  const { queueArn, roleArn, app, environment } = mediaConvertConfig();
  const { Job } = await mediaConvert().send(
    new CreateJobCommand({
      Queue: queueArn,
      Role: roleArn,
      // Idempotency token: a call retried within a minute returns the same job.
      ClientRequestToken: input.videoId,
      Settings: previewJobSettings(input),
      // The same tags as the stack's resources; the environment role reads only jobs carrying its
      // own environment tag (infra/environment.yaml).
      Tags: app && environment ? { project: app, environment } : undefined,
    }),
  );
  if (!Job?.Id) throw new Error("MediaConvert returned no job id");
  return Job.Id;
}

export type PreviewJobStatus =
  | { status: "InProgress" }
  | { status: "Complete" }
  /** detail is for logs: MediaConvert's messages quote S3 paths, which name the account. */
  | { status: "Failed"; reason: string; detail?: string };

export async function getPreviewJob(jobId: string): Promise<PreviewJobStatus> {
  const { Job } = await mediaConvert().send(new GetJobCommand({ Id: jobId }));
  switch (Job?.Status) {
    case "COMPLETE":
      return { status: "Complete" };
    case "ERROR": {
      // Codes: https://docs.aws.amazon.com/mediaconvert/latest/ug/mediaconvert_error_codes.html
      const code = Job.ErrorCode ? ` (MediaConvert error ${Job.ErrorCode})` : "";
      return { status: "Failed", reason: `the video couldn't be converted${code}`, detail: Job.ErrorMessage };
    }
    case "CANCELED":
      return { status: "Failed", reason: "the conversion was canceled" };
    default:
      return { status: "InProgress" };
  }
}
